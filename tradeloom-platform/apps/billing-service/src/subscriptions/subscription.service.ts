import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_PLAN_KEY, PrismaService } from '@app/shared';
import type { SetShopPlanDto, ShopPlan, TenantFeature } from '@app/shared';
import type { Prisma } from '@prisma/client';
import { holdsPlan } from './plan-grants';

interface Reviewer {
  reviewerId: string;
  reviewerTenantId: string;
}

// What a shop has (docs/design/billing.md § 4, § 5): its Subscription, and the features
// and allowance its plan gives (Tenant.features, Tenant.chatMessages), written together.
// B2: approval makes a shop `free` on its plan, as every shop was before billing; trials
// and payments (B3, B4) change that.

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** auth-service's `tenant_signed_up`: the pending subscription on the plan asked for */
  async signedUp(tenantId: string, planKey: string): Promise<void> {
    const plan = await this.prisma.plan.findUnique({ where: { key: planKey } });
    if (!plan) {
      // Signup checked it; it was deleted in between. The operator chooses on Signups
      this.logger.warn({ event: 'signup_plan_missing', tenantId, planKey });
    }
    const created = await this.ensure(tenantId, plan?.key);
    this.logger.log({
      event: 'subscription_created',
      tenantId,
      planKey: created.planKey,
    });
  }

  /** auth-service's `tenant_approved`: a pending shop becomes free on its plan (B2) */
  async approved(tenantId: string): Promise<void> {
    const subscription = await this.ensure(tenantId);
    if (subscription.state !== 'pending') return;
    const plan = await this.prisma.plan.findUniqueOrThrow({
      where: { key: subscription.planKey },
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { tenantId },
        data: { state: 'free' },
      });
      await applyPlan(tx, tenantId, plan);
    });
    this.logger.log({
      event: 'subscription_started',
      tenantId,
      planKey: plan.key,
      state: 'free',
    });
  }

  /** The operator's Change plan (Signups, Shops): takes effect on the shop's next request */
  async setPlan(
    tenantId: string,
    reviewer: Reviewer,
    dto: SetShopPlanDto,
  ): Promise<ShopPlan> {
    if (tenantId === reviewer.reviewerTenantId) {
      throw new BadRequestException("Your own shop's plan is not changed here");
    }
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });
    if (!tenant) throw new NotFoundException('Shop not found');
    const plan = await this.prisma.plan.findUnique({
      where: { key: dto.plan },
    });
    if (!plan) throw new BadRequestException(`Unknown plan '${dto.plan}'`);
    await this.ensure(tenantId);
    const subscription = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.subscription.update({
        where: { tenantId },
        data: { planKey: plan.key },
      });
      if (holdsPlan(updated.state)) await applyPlan(tx, tenantId, plan);
      return updated;
    });
    this.logger.log({
      event: 'subscription_plan_set',
      tenantId,
      planKey: plan.key,
      reviewerId: reviewer.reviewerId,
    });
    return { key: plan.key, name: plan.name, state: subscription.state };
  }

  /**
   * The shop's subscription, made when missing (a signup whose event was lost): on the
   * plan asked for, else the plan whose features the shop has, else the default plan.
   * Pending until approval, free when the shop is already approved.
   */
  private async ensure(tenantId: string, planKey?: string) {
    const existing = await this.prisma.subscription.findUnique({
      where: { tenantId },
    });
    if (existing) return existing;
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { approval: true, features: true },
    });
    const key = planKey ?? (await this.planWithFeatures(tenant.features));
    return this.prisma.subscription.upsert({
      where: { tenantId },
      create: {
        tenantId,
        planKey: key,
        state: tenant.approval === 'approved' ? 'free' : 'pending',
      },
      update: {},
    });
  }

  private async planWithFeatures(features: TenantFeature[]): Promise<string> {
    const plans = await this.prisma.plan.findMany({
      select: { key: true, features: true },
    });
    const wanted = new Set(features);
    const same = plans.find(
      (plan) =>
        plan.features.length === wanted.size &&
        plan.features.every((feature) => wanted.has(feature)),
    );
    return same?.key ?? DEFAULT_PLAN_KEY;
  }
}

/** The shop's features and allowance from its plan */
async function applyPlan(
  tx: Prisma.TransactionClient,
  tenantId: string,
  plan: { features: TenantFeature[]; monthlyMessages: number },
): Promise<void> {
  await tx.tenant.update({
    where: { id: tenantId },
    data: { features: plan.features, chatMessages: plan.monthlyMessages },
  });
}
