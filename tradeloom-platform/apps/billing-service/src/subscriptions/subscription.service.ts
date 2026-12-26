import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_PLAN_KEY, PrismaService } from '@app/shared';
import type { SetShopPlanDto, ShopPlan, TenantFeature } from '@app/shared';
import { Prisma } from '@prisma/client';
import type Stripe from 'stripe';
import { holdsPlan } from './plan-grants';
import { decideSync, itemOf, stateFromStripe } from '../stripe/stripe-sync';

/** A webhook event being handled: recorded with the write, so it is applied once */
export interface HandledEvent {
  id: string;
  type: string;
}

interface Reviewer {
  reviewerId: string;
  reviewerTenantId: string;
}

// What a shop has (docs/design/billing.md § 4, § 5): its Subscription, and the features
// and allowance its plan gives (Tenant.features, Tenant.chatMessages), written together.
// B2: approval makes a shop `free` on its plan, as every shop was before billing; trials
// come with B4. B3: what a shop pays comes from Stripe (syncFromStripe), never from the
// browser's return from Checkout.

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
    const current = await this.ensure(tenantId);
    if (paysThroughStripe(current)) {
      // Stripe would keep charging the old plan: the shop's admin changes it (Settings → Billing)
      throw new ConflictException(
        "This shop pays through Stripe: its plan is changed in the shop's Settings → Billing",
      );
    }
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
   * A Stripe subscription as Stripe has it now (a webhook re-reads it, so late or repeated
   * events cannot undo a newer state): its plan, state, price and period on the shop it
   * names, and the shop's features and allowance. With `event`, the event is recorded in
   * the same transaction; a second delivery of it is a no-op. Never applied to another
   * shop's Stripe customer or as a second running subscription (logged for a refund).
   */
  async syncFromStripe(
    subscription: Stripe.Subscription,
    event?: HandledEvent,
  ): Promise<void> {
    const tenantId = subscription.metadata.tenantId;
    const row = tenantId
      ? await this.prisma.subscription.findUnique({ where: { tenantId } })
      : await this.prisma.subscription.findUnique({
          where: { stripeSubscriptionId: subscription.id },
        });
    const context = {
      tenantId: row?.tenantId ?? tenantId ?? null,
      stripeSubscriptionId: subscription.id,
      status: subscription.status,
    };
    const decision = row ? decideSync(row, subscription) : 'customer_mismatch';
    if (decision !== 'apply' || !row) {
      const log = { event: `stripe_subscription_${decision}`, ...context };
      if (decision === 'ignore_old') this.logger.debug(log);
      else this.logger.error(log);
      await this.recordEvent(event);
      return;
    }
    const item = itemOf(subscription);
    const price = item
      ? await this.prisma.planPrice.findUnique({
          where: { stripePriceId: item.priceId },
          include: { plan: true },
        })
      : null;
    if (!price) {
      // A price made outside Tradeloom (Stripe's dashboard): the state still follows
      this.logger.error({
        event: 'stripe_price_unknown',
        ...context,
        stripePriceId: item?.priceId ?? null,
      });
    }
    const state = stateFromStripe(subscription.status) ?? row.state;
    const plan =
      price?.plan ??
      (await this.prisma.plan.findUniqueOrThrow({
        where: { key: row.planKey },
      }));
    const duplicate = await this.prisma.$transaction(async (tx) => {
      if (event && !(await claimEvent(tx, event))) return true;
      await tx.subscription.update({
        where: { tenantId: row.tenantId },
        data: {
          planKey: plan.key,
          state,
          stripeSubscriptionId: subscription.id,
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
          ...(price && {
            planPriceId: price.id,
            currency: price.currency,
            interval: price.interval,
          }),
          ...(item && { currentPeriodEnd: item.currentPeriodEnd }),
        },
      });
      await applyPlan(
        tx,
        row.tenantId,
        holdsPlan(state) ? plan : { features: [], monthlyMessages: 0 },
      );
      return false;
    });
    if (duplicate) return;
    this.logger.log({
      event: 'stripe_subscription_synced',
      ...context,
      tenantId: row.tenantId,
      planKey: plan.key,
      state,
      stripeEvent: event?.type ?? 'api',
    });
  }

  /** A webhook event that changes nothing here, recorded as handled */
  async recordEvent(event?: HandledEvent): Promise<void> {
    if (!event) return;
    await this.prisma.$transaction((tx) => claimEvent(tx, event));
  }

  /** The shop's Stripe customer, saved once (a second one made at the same time loses) */
  async linkCustomer(tenantId: string, customerId: string): Promise<string> {
    await this.prisma.subscription.updateMany({
      where: { tenantId, stripeCustomerId: null },
      data: { stripeCustomerId: customerId },
    });
    const saved = await this.prisma.subscription.findUniqueOrThrow({
      where: { tenantId },
      select: { stripeCustomerId: true },
    });
    return saved.stripeCustomerId ?? customerId;
  }

  /** The shop's subscription with its plan and what it pays (made when missing) */
  async find(tenantId: string) {
    await this.ensure(tenantId);
    return this.prisma.subscription.findUniqueOrThrow({
      where: { tenantId },
      include: { plan: true, planPrice: true },
    });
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

/** A running Stripe subscription: plan changes go through Stripe */
export const paysThroughStripe = (row: {
  state: string;
  stripeSubscriptionId: string | null;
}) =>
  row.stripeSubscriptionId !== null &&
  (row.state === 'active' || row.state === 'past_due');

/** Records the event; false when it was already handled (a concurrent delivery) */
async function claimEvent(
  tx: Prisma.TransactionClient,
  event: HandledEvent,
): Promise<boolean> {
  const { count } = await tx.stripeEvent.createMany({
    data: [{ id: event.id, type: event.type }],
    skipDuplicates: true,
  });
  return count === 1;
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
