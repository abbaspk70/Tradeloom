import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  BillingEvents,
  EmailOutbox,
  PrismaService,
  getErrorMessage,
  getErrorStack,
  pageArgs,
  shopPlanSelect,
  toPage,
  toShopPlan,
  uiLanguageOf,
} from '@app/shared';
import type {
  SignupReview,
  SignupReviewPage,
  SignupReviewQuery,
} from '@app/shared';
import { Prisma, UserRole } from '@prisma/client';

// Signups waiting for Tradeloom's operator (docs/design/signup-approval.md). Platform
// level, not one shop's: only super admins reach it, and it reads and writes every
// tenant's approval. While billing-service's setting says signups are not approved by
// hand, a waiting shop opens when its owner confirms the email instead. Owns Tenant.approval; whether a shop's people may sign in is
// tenant-access.ts. The shop's plan is billing-service's (docs/design/billing.md § 4): its
// Subscription is read here for the list, and approval is passed on as `tenant_approved`.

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
    select: {
      firstName: true,
      lastName: true,
      email: true,
      emailVerifiedAt: true,
    },
  },
  subscription: { select: shopPlanSelect },
} satisfies Prisma.TenantSelect;
type SignupReviewRow = Prisma.TenantGetPayload<{
  select: typeof signupReviewSelect;
}>;

// billing-service's one settings row
const BILLING_SETTINGS_ID = 1;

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
    private readonly billing: BillingEvents,
  ) {}

  /** Whether signups wait for the operator: billing-service's setting (no row: yes) */
  async approvesByHand(): Promise<boolean> {
    const settings = await this.prisma.billingSettings.findUnique({
      where: { id: BILLING_SETTINGS_ID },
      select: { approveSignupsByHand: true },
    });
    return settings?.approveSignupsByHand ?? true;
  }

  /**
   * A waiting shop whose owner just confirmed the email opens, when signups are not
   * approved by hand: approval starts its trial (billing-service). A rejected shop, or one
   * waiting while approval is by hand, stays as it is. True when it opened.
   */
  async approveOnConfirmedEmail(tenantId: string): Promise<boolean> {
    if (await this.approvesByHand()) return false;
    const { count } = await this.prisma.tenant.updateMany({
      // A shop the operator switched off stays waiting
      where: { id: tenantId, approval: 'pending', isActive: true },
      data: { approval: 'approved', reviewedAt: new Date() },
    });
    if (count === 0) return false;
    this.logger.log({ event: 'signup_approved_on_email', tenantId });
    try {
      await this.billing.publish({ kind: 'tenant_approved', tenantId });
    } catch (error) {
      // The link is used: failing here would leave the owner with no way to retry. A lost
      // event leaves the subscription pending; the operator's Approve sends it again.
      this.logger.error(
        {
          event: 'billing_approval_event_failed',
          tenantId,
          error: getErrorMessage(error),
        },
        getErrorStack(error),
      );
    }
    return true;
  }

  /**
   * Tells every super admin about a new shop: to approve, or, when signups are not
   * approved by hand (`opensOnConfirm`), as information. Called after the signup
   * committed: a failed email must not fail the signup (the person could not sign up
   * again with the same email), so each failure is logged and the shop waits on the
   * Signups screen.
   */
  async alertReviewers(
    tenant: { id: string; name: string },
    planName: string,
    owner: { firstName: string; lastName: string; email: string },
    opensOnConfirm: boolean,
  ): Promise<void> {
    const reviewers = await this.prisma.user.findMany({
      where: { role: UserRole.SUPER_ADMIN, isActive: true },
      select: { email: true, language: true },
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
            language: uiLanguageOf(reviewer.language),
            data: {
              shopName: tenant.name,
              ownerName: `${owner.firstName} ${owner.lastName}`,
              ownerEmail: owner.email,
              plan: planName,
              ...(opensOnConfirm && { opensOnConfirm }),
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
    // Demos are approved when made and listed on their own (go-to-market.md M3)
    const where: Prisma.TenantWhereInput = {
      approval: query.approval,
      demoUntil: null,
    };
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
    // billing-service starts the shop's plan; on every approve, so a retry after a failed
    // queue still reaches it (the handler does nothing for a started subscription)
    await this.billing.publish({ kind: 'tenant_approved', tenantId });
    const approved = await this.findReviewable(tenantId, reviewer);
    // Approving twice sends one email
    if (count === 1) {
      this.logger.log({
        event: 'signup_approved',
        tenantId,
        reviewerId: reviewer.reviewerId,
      });
      if (approved.owner) {
        // The owner's language for the email (not in the screen's answer)
        const owner = await this.prisma.user.findFirst({
          where: { tenantId, email: approved.owner.email },
          select: { language: true },
        });
        await this.emails.queue({
          tenantId,
          kind: 'signup_approved',
          to: approved.owner.email,
          language: uiLanguageOf(owner?.language),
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

function toSignupReview({
  users,
  subscription,
  ...tenant
}: SignupReviewRow): SignupReview {
  return {
    ...tenant,
    reviewedAt: tenant.reviewedAt?.toISOString() ?? null,
    createdAt: tenant.createdAt.toISOString(),
    owner: users[0] ? toOwner(users[0]) : null,
    plan: subscription ? toShopPlan(subscription) : null,
  };
}

function toOwner({
  emailVerifiedAt,
  ...owner
}: SignupReviewRow['users'][number]): NonNullable<SignupReview['owner']> {
  return { ...owner, emailConfirmed: emailVerifiedAt !== null };
}
