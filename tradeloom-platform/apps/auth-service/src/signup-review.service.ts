import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  EmailOutbox,
  PrismaService,
  getErrorMessage,
  getErrorStack,
  TENANT_PLANS,
  pageArgs,
  planOf,
  toPage,
} from '@app/shared';
import type {
  SetTenantFeaturesDto,
  TenantFeature,
  SignupReview,
  SignupReviewPage,
  SignupReviewQuery,
} from '@app/shared';
import { Prisma, UserRole } from '@prisma/client';

// Signups waiting for Tradeloom's operator (docs/design/signup-approval.md). Platform
// level, not one shop's: only super admins reach it, and it reads and writes every
// tenant's approval. Owns Tenant.approval and Tenant.features (the shop's plan,
// docs/design/chatbot.md § 1); whether a shop's people may sign in is tenant-access.ts.

const signupReviewSelect = {
  id: true,
  name: true,
  slug: true,
  domain: true,
  approval: true,
  reviewedAt: true,
  features: true,
  createdAt: true,
  users: {
    where: { isOwner: true },
    select: { firstName: true, lastName: true, email: true },
  },
} satisfies Prisma.TenantSelect;
type SignupReviewRow = Prisma.TenantGetPayload<{
  select: typeof signupReviewSelect;
}>;

interface Reviewer {
  reviewerId: string;
  reviewerTenantId: string;
}

@Injectable()
export class SignupReviewService {
  private readonly logger = new Logger(SignupReviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailOutbox,
  ) {}

  /**
   * Tells every super admin about a new shop. Called after the signup committed: a
   * failed email must not fail the signup (the person could not sign up again with the
   * same email), so each failure is logged and the shop waits on the Signups screen.
   */
  async alertReviewers(
    tenant: { id: string; name: string; features: TenantFeature[] },
    owner: { firstName: string; lastName: string; email: string },
  ): Promise<void> {
    const reviewers = await this.prisma.user.findMany({
      where: { role: UserRole.SUPER_ADMIN, isActive: true },
      select: { email: true },
    });
    if (reviewers.length === 0) {
      this.logger.warn({
        event: 'signup_without_reviewer',
        tenantId: tenant.id,
      });
      return;
    }
    await Promise.all(
      reviewers.map((reviewer) =>
        this.emails
          .queue({
            tenantId: tenant.id,
            kind: 'signup_review_alert',
            to: reviewer.email,
            data: {
              shopName: tenant.name,
              ownerName: `${owner.firstName} ${owner.lastName}`,
              ownerEmail: owner.email,
              plan: planLabel(tenant.features),
            },
            ref: { resourceType: 'tenant', resourceId: tenant.id },
          })
          .catch((error: unknown) =>
            this.logger.error(
              {
                event: 'signup_alert_failed',
                tenantId: tenant.id,
                error: getErrorMessage(error),
              },
              getErrorStack(error),
            ),
          ),
      ),
    );
  }

  async list(query: SignupReviewQuery): Promise<SignupReviewPage> {
    const where: Prisma.TenantWhereInput = { approval: query.approval };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({
        where,
        select: signupReviewSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.tenant.count({ where }),
    ]);
    return toPage(rows.map(toSignupReview), total, query);
  }

  /** Lets the shop's people in; a rejected signup may be approved later */
  async approve(tenantId: string, reviewer: Reviewer): Promise<SignupReview> {
    await this.findReviewable(tenantId, reviewer);
    const { count } = await this.prisma.tenant.updateMany({
      where: { id: tenantId, approval: { not: 'approved' } },
      data: { approval: 'approved', reviewedAt: new Date() },
    });
    const approved = await this.findReviewable(tenantId, reviewer);
    // Approving twice sends one email
    if (count === 1) {
      this.logger.log({
        event: 'signup_approved',
        tenantId,
        reviewerId: reviewer.reviewerId,
      });
      if (approved.owner) {
        await this.emails.queue({
          tenantId,
          kind: 'signup_approved',
          to: approved.owner.email,
          data: {
            shopName: approved.name,
            firstName: approved.owner.firstName,
          },
          ref: { resourceType: 'tenant', resourceId: tenantId },
        });
      }
    }
    return approved;
  }

  /** Only a waiting signup: an approved shop is switched off with Tenant.isActive */
  async reject(tenantId: string, reviewer: Reviewer): Promise<SignupReview> {
    await this.findReviewable(tenantId, reviewer);
    const { count } = await this.prisma.tenant.updateMany({
      where: { id: tenantId, approval: 'pending' },
      data: { approval: 'rejected', reviewedAt: new Date() },
    });
    const rejected = await this.findReviewable(tenantId, reviewer);
    if (count === 0 && rejected.approval !== 'rejected') {
      throw new ConflictException('Only a waiting signup can be rejected');
    }
    if (count === 1) {
      this.logger.log({
        event: 'signup_rejected',
        tenantId,
        reviewerId: reviewer.reviewerId,
      });
    }
    return rejected;
  }

  /**
   * The shop's plan: its whole list of features. Works in every approval state, so the
   * plan can be set before approving. Takes effect on the shop's next request.
   */
  async setFeatures(
    tenantId: string,
    reviewer: Reviewer,
    dto: SetTenantFeaturesDto,
  ): Promise<SignupReview> {
    const before = await this.findReviewable(tenantId, reviewer);
    await this.prisma.tenant.updateMany({
      where: { id: tenantId },
      data: { features: dto.features },
    });
    this.logger.log({
      event: 'tenant_features_set',
      tenantId,
      reviewerId: reviewer.reviewerId,
      before: before.features,
      features: dto.features,
    });
    return this.findReviewable(tenantId, reviewer);
  }

  private async findReviewable(
    tenantId: string,
    reviewer: Reviewer,
  ): Promise<SignupReview> {
    // A super admin deciding on their own shop could lock themselves out
    if (tenantId === reviewer.reviewerTenantId) {
      throw new BadRequestException('Your own shop is not reviewed here');
    }
    const row = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: signupReviewSelect,
    });
    if (!row) throw new NotFoundException('Signup not found');
    return toSignupReview(row);
  }
}

function toSignupReview({ users, ...tenant }: SignupReviewRow): SignupReview {
  return {
    ...tenant,
    reviewedAt: tenant.reviewedAt?.toISOString() ?? null,
    createdAt: tenant.createdAt.toISOString(),
    owner: users[0] ?? null,
  };
}

/** The plan's name, or the features for a set no plan has */
function planLabel(features: TenantFeature[]): string {
  const plan = planOf(features);
  return plan ? TENANT_PLANS[plan].label : features.join(', ') || 'no features';
}
