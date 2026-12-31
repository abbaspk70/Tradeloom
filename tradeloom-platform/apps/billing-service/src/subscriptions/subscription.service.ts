import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_PLAN_KEY,
  DEMO_PLAN_KEY,
  PrismaService,
  afterMonths,
  retentionTakesEffectAt,
  shopPlanSelect,
  toShopPlan,
} from '@app/shared';
import type {
  SetShopPlanDto,
  ShopPlan,
  SubscriptionState,
  TenantFeature,
} from '@app/shared';
import { Prisma } from '@prisma/client';
import type Stripe from 'stripe';
import { grantsFor, type GrantSubject } from './plan-grants';
import { BillingEmailsService } from './billing-emails.service';
import { writeOwnPrices } from './own-prices';
import { StripeAccount } from '../stripe/stripe-account';
import {
  decideSync,
  endsWithoutRenewal,
  itemOf,
  stateFromStripe,
} from '../stripe/stripe-sync';

const DAY_MS = 24 * 60 * 60 * 1000;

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
// Approval starts a trial (B4) while payments are on, else the shop is `free` on its plan
// as every shop was before billing. What a shop pays comes from Stripe (syncFromStripe),
// never from the browser's return from Checkout. The emails a change decides go out after
// it commits.

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
    private readonly emails: BillingEmailsService,
  ) {}

  /** auth-service's `tenant_signed_up`: the pending subscription on the plan asked for */
  async signedUp(tenantId: string, planKey: string): Promise<void> {
    const plan = await this.prisma.plan.findUnique({ where: { key: planKey } });
    if (!plan) {
      // Signup checked it; it was deleted in between. The operator chooses on Signups
      this.logger.warn({ event: 'signup_plan_missing', tenantId, planKey });
    }
    // Pending even when the shop is approved already: its approval follows and starts it
    const created = await this.ensure(tenantId, plan?.key, 'pending');
    this.logger.log({
      event: 'subscription_created',
      tenantId,
      planKey: created.planKey,
    });
  }

  /**
   * auth-service's `demo_created` (docs/design/go-to-market.md M3): the demo's subscription,
   * free on the Demo plan, so it is never billed. auth-service gave the shop the plan's
   * features and allowance when it made it.
   */
  async demoCreated(tenantId: string): Promise<void> {
    const subscription = await this.ensure(tenantId, DEMO_PLAN_KEY);
    this.logger.log({
      event: 'demo_subscription_created',
      tenantId,
      planKey: subscription.planKey,
      state: subscription.state,
    });
  }

  /**
   * auth-service's `demo_plan_chosen`: the plan the prospect gets once they accept the
   * hand-over, pending until then (the demo keeps the Demo plan's features). Their
   * acceptance's `tenant_approved` starts it like any approved signup, trial included.
   * Only while the shop is still a demo.
   */
  async demoPlanChosen(tenantId: string, planKey: string): Promise<void> {
    const plan = await this.prisma.plan.findUnique({ where: { key: planKey } });
    if (!plan) {
      // Checked at the hand-over; deleted in between. The operator chooses on Shops later
      this.logger.warn({ event: 'demo_plan_missing', tenantId, planKey });
      return;
    }
    await this.ensure(tenantId, DEMO_PLAN_KEY);
    const { count } = await this.prisma.subscription.updateMany({
      where: { tenantId, tenant: { is: { demoUntil: { not: null } } } },
      data: { planKey, state: 'pending' },
    });
    this.logger.log({
      event: count ? 'demo_plan_chosen' : 'demo_plan_chosen_not_a_demo',
      tenantId,
      planKey,
    });
  }

  /**
   * auth-service's `tenant_approved`: a pending shop starts its trial (trialDays, the
   * trial's messages, no card). While payments are off (no Stripe keys) or trials are 0
   * days, it is free on its plan instead: a trial must never end without a way to pay.
   */
  async approved(tenantId: string, now = new Date()): Promise<void> {
    // A signup whose event was lost: made pending here, so approval still starts it
    const subscription = await this.ensure(tenantId, undefined, 'pending');
    if (subscription.state !== 'pending') return;
    const [plan, settings] = await Promise.all([
      this.prisma.plan.findUniqueOrThrow({
        where: { key: subscription.planKey },
      }),
      this.settings(),
    ]);
    const trial = this.account.mode !== 'off' && settings.trialDays > 0;
    const state: SubscriptionState = trial ? 'trialing' : 'free';
    const trialEndsAt = trial
      ? new Date(now.getTime() + settings.trialDays * DAY_MS)
      : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { tenantId },
        data: { state, trialEndsAt },
      });
      await applyGrants(
        tx,
        tenantId,
        { ...subscription, state },
        plan,
        settings.trialMessages,
      );
    });
    this.logger.log({
      event: 'subscription_started',
      tenantId,
      planKey: plan.key,
      state,
      trialEndsAt: trialEndsAt?.toISOString() ?? null,
    });
  }

  /**
   * A trial without a Stripe subscription whose end has passed: ended, features and
   * allowance off, and the admins told. Conditional, so a payment at the same moment wins.
   */
  async endTrial(tenantId: string, now = new Date()): Promise<boolean> {
    const ended = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.subscription.updateMany({
        where: {
          tenantId,
          state: 'trialing',
          stripeSubscriptionId: null,
          trialEndsAt: { lte: now },
        },
        data: { state: 'ended', endedAt: now },
      });
      if (count === 0) return null;
      const row = await tx.subscription.findUniqueOrThrow({
        where: { tenantId },
        include: { plan: true },
      });
      // The trial's messages do not matter once ended
      await applyGrants(tx, tenantId, row, row.plan, 0);
      return row;
    });
    if (!ended) return false;
    this.logger.log({ event: 'trial_ended', tenantId, planKey: ended.planKey });
    await this.emails.toAdmins(tenantId, 'billing_access_ended', {
      planName: ended.plan.name,
      reason: 'trial',
      ...(await this.dataDeletedAt(now)),
    });
    return true;
  }

  /** "Your trial ends in 3 days", once per trial (claimed before it is queued) */
  async remindTrialEnding(
    tenantId: string,
    now = new Date(),
  ): Promise<boolean> {
    const { count } = await this.prisma.subscription.updateMany({
      where: {
        tenantId,
        state: 'trialing',
        stripeSubscriptionId: null,
        trialReminderSentAt: null,
      },
      data: { trialReminderSentAt: now },
    });
    if (count === 0) return false;
    const subscription = await this.prisma.subscription.findUniqueOrThrow({
      where: { tenantId },
      include: { plan: true },
    });
    await this.emails.toAdmins(tenantId, 'billing_trial_ending', {
      planName: subscription.plan.name,
      endsAt: (subscription.trialEndsAt ?? now).toISOString(),
    });
    return true;
  }

  /**
   * The operator's Change plan (Signups, Shops): the plan, optionally free (given by
   * Tradeloom, also from a trial or after the end) and the shop's own deal. Takes effect
   * on the shop's next request. A shop paying through Stripe keeps its plan and state
   * (its admin changes them in Settings → Billing); its own deal can still be set.
   */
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
    if (
      paysThroughStripe(current) &&
      (plan.key !== current.planKey || dto.free)
    ) {
      // Stripe would keep charging the old plan: the shop's admin changes it (Settings → Billing)
      throw new ConflictException(
        "This shop pays through Stripe: its plan is changed in the shop's Settings → Billing",
      );
    }
    if (dto.free && current.state === 'pending') {
      throw new BadRequestException(
        'A shop waiting for approval is made free by approving it',
      );
    }
    const { trialMessages } = await this.settings();
    const { updated, prices } = await this.prisma.$transaction(async (tx) => {
      const prices = await writeOwnPrices(
        tx,
        tenantId,
        plan.key,
        dto.deal === undefined ? undefined : (dto.deal?.prices ?? []),
      );
      const row = await tx.subscription.update({
        where: { tenantId },
        data: {
          planKey: plan.key,
          ...(dto.free && { state: 'free' as const, endedAt: null }),
          ...(dto.deal !== undefined && {
            dealMessages: dto.deal?.messages ?? null,
            dealFeatures: dto.deal?.features ?? [],
            dealNote: dto.deal?.note || null,
          }),
        },
        select: shopPlanSelect,
      });
      // An ended shop keeps holding nothing; it gets the plan when it pays
      if (row.state !== 'ended') {
        await applyGrants(tx, tenantId, row, plan, trialMessages);
      }
      return { updated: row, prices };
    });
    this.logger.log({
      event: 'subscription_plan_set',
      tenantId,
      planKey: plan.key,
      state: updated.state,
      free: dto.free ?? false,
      deal: dto.deal === undefined ? 'kept' : dto.deal ? 'set' : 'removed',
      ownPricesAdded: prices.added,
      ownPricesStopped: prices.stopped,
      reviewerId: reviewer.reviewerId,
    });
    return toShopPlan(updated);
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
    const { trialMessages, graceDays } = await this.settings();
    const failedNow = state === 'past_due' && row.state !== 'past_due';
    const endedNow = state === 'ended' && row.state !== 'ended';
    const duplicate = await this.prisma.$transaction(async (tx) => {
      if (event && !(await claimEvent(tx, event))) return true;
      await tx.subscription.update({
        where: { tenantId: row.tenantId },
        data: {
          planKey: plan.key,
          state,
          // When it became ended; an ended shop deleted later counts from it
          endedAt:
            state !== 'ended'
              ? null
              : row.state === 'ended'
                ? (row.endedAt ?? new Date())
                : new Date(),
          stripeSubscriptionId: subscription.id,
          cancelAtPeriodEnd: endsWithoutRenewal(subscription),
          // The grace days count from the first failure, not from each retry
          pastDueSince:
            state === 'past_due' ? (row.pastDueSince ?? new Date()) : null,
          ...(subscription.trial_end && {
            trialEndsAt: new Date(subscription.trial_end * 1000),
          }),
          ...(price && {
            planPriceId: price.id,
            currency: price.currency,
            interval: price.interval,
          }),
          ...(item && { currentPeriodEnd: item.currentPeriodEnd }),
          // A move to a new price (B6d) is done once the shop pays another price (moved,
          // or a plan changed), and void once it ended
          ...(((price && price.id !== row.planPriceId) ||
            state === 'ended') && {
            priceMoveToId: null,
            priceMoveAt: null,
          }),
        },
      });
      await applyGrants(
        tx,
        row.tenantId,
        { ...row, state },
        plan,
        trialMessages,
      );
      return false;
    });
    if (duplicate) return;
    if (failedNow) {
      await this.emails.toAdmins(row.tenantId, 'billing_payment_failed', {
        planName: plan.name,
        graceDays,
      });
    }
    if (endedNow) {
      await this.emails.toAdmins(row.tenantId, 'billing_access_ended', {
        planName: plan.name,
        reason: row.state === 'past_due' ? 'payment' : 'cancelled',
        ...(await this.dataDeletedAt(new Date())),
      });
    }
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
   * Pending until approval, free when the shop is already approved; `state` for the
   * signup and approval events, which start every subscription pending.
   */
  private async ensure(tenantId: string, planKey?: string, state?: 'pending') {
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
        state: state ?? (tenant.approval === 'approved' ? 'free' : 'pending'),
      },
      update: {},
    });
  }

  /**
   * When a shop ending now has its data deleted, for the ended email: the operator's
   * `endedShopMonths` (RetentionSettings, tenant-service's; read only), never before a
   * saved change counts. Nothing when ended shops are kept.
   */
  private async dataDeletedAt(now: Date): Promise<{ deletesAt?: string }> {
    const retention = await this.prisma.retentionSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { endedShopMonths: true, updatedAt: true },
    });
    if (retention.endedShopMonths === null) return {};
    const at = Math.max(
      afterMonths(now, retention.endedShopMonths).getTime(),
      retentionTakesEffectAt(retention.updatedAt).getTime(),
    );
    return { deletesAt: new Date(at).toISOString() };
  }

  private settings() {
    return this.prisma.billingSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { trialDays: true, trialMessages: true, graceDays: true },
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

/** A running Stripe subscription (paying, a failed payment, or a trial with a card): plan changes go through Stripe */
export const paysThroughStripe = (row: {
  state: string;
  stripeSubscriptionId: string | null;
}) =>
  row.stripeSubscriptionId !== null &&
  (row.state === 'active' ||
    row.state === 'past_due' ||
    row.state === 'trialing');

/** Records the event; false when it was already handled (a concurrent delivery) */
export async function claimEvent(
  tx: Prisma.TransactionClient,
  event: HandledEvent,
): Promise<boolean> {
  const { count } = await tx.stripeEvent.createMany({
    data: [{ id: event.id, type: event.type }],
    skipDuplicates: true,
  });
  return count === 1;
}

/** The shop's features and allowance in its state (none when ended, the trial's messages in a trial) */
async function applyGrants(
  tx: Prisma.TransactionClient,
  tenantId: string,
  subject: GrantSubject,
  plan: { features: TenantFeature[]; monthlyMessages: number },
  trialMessages: number,
): Promise<void> {
  await tx.tenant.update({
    where: { id: tenantId },
    data: grantsFor(subject, plan, trialMessages),
  });
}
