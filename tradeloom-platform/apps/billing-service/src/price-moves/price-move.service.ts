import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  PrismaService,
  capped,
  getErrorMessage,
  getErrorStack,
} from '@app/shared';
import type { PriceMoveStarted, PriceMoves } from '@app/shared';
import type { PlanPrice } from '@prisma/client';
import { BillingSettingsService } from '../plans/billing-settings.service';
import { StripeAccount } from '../stripe/stripe-account';
import { StripeCatalogService } from '../stripe/stripe-catalog.service';
import { itemOf } from '../stripe/stripe-sync';
import { BillingEmailsService } from '../subscriptions/billing-emails.service';
import { PAYING_STATES } from '../subscriptions/plan-grants';
import { SubscriptionService } from '../subscriptions/subscription.service';

// A new price for those paying an earlier one (docs/design/billing.md § 2, B6d). A changed
// amount is a new current PlanPrice; shops already paying keep their Stripe price until the
// operator moves them: each shop's admins are emailed now, and the notice period later (Billing
// settings' priceNoticeDays, the terms' notice; a started move keeps its date) the
// hourly clock puts Stripe's subscription item on the new price without proration, so the
// new amount is charged from the next renewal. Stripe's answer goes through syncFromStripe,
// which also drops a move once the shop pays another price or its plan ends.

const DAY_MS = 24 * 60 * 60 * 1000;

type Slot = Pick<PlanPrice, 'currency' | 'interval'>;
const sameSlot = (a: Slot, b: Slot) =>
  a.currency === b.currency && a.interval === b.interval;

/** The price this shop should pay now in its slot: its own current one, else the plan's */
export function targetPrice(
  tenantId: string,
  slot: Slot,
  current: PlanPrice[],
): PlanPrice | null {
  return (
    current.find((p) => p.tenantId === tenantId && sameSlot(p, slot)) ??
    current.find((p) => p.tenantId === null && sameSlot(p, slot)) ??
    null
  );
}

const priceOf = (price: PlanPrice) => ({
  currency: price.currency,
  interval: price.interval,
  amount: price.amount,
});

@Injectable()
export class PriceMoveService {
  private readonly logger = new Logger(PriceMoveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
    private readonly catalog: StripeCatalogService,
    private readonly subscriptions: SubscriptionService,
    private readonly emails: BillingEmailsService,
    private readonly settings: BillingSettingsService,
  ) {}

  /** The plan's paying shops whose price is not the one they would get now */
  async list(planKey: string): Promise<PriceMoves> {
    await this.findPlan(planKey);
    const shops = (await this.onEarlierPrices(planKey)).map((shop) => ({
      tenantId: shop.tenantId,
      name: shop.name,
      from: priceOf(shop.from),
      to: shop.to ? priceOf(shop.to) : null,
      ownPrice: shop.to?.tenantId != null,
      movesAt:
        shop.to && shop.moveToId === shop.to.id && shop.moveAt
          ? shop.moveAt.toISOString()
          : null,
    }));
    return {
      noticeDays: await this.settings.priceNoticeDays(),
      shops: capped(shops, 'priceMoves.list'),
    };
  }

  /**
   * Tell every shop on an earlier price, not told yet of its current one, and move it in
   * the notice period of Billing settings. The move is written first and undone if its email cannot be queued,
   * so no shop moves without notice.
   */
  async start(
    planKey: string,
    now: Date = new Date(),
  ): Promise<PriceMoveStarted> {
    const plan = await this.findPlan(planKey);
    const noticeDays = await this.settings.priceNoticeDays();
    const movesAt = new Date(now.getTime() + noticeDays * DAY_MS);
    let started = 0;
    let failed = 0;
    for (const shop of await this.onEarlierPrices(planKey)) {
      const to = shop.to;
      if (!to || shop.moveToId === to.id) continue;
      const claimed = await this.prisma.subscription.updateMany({
        where: {
          tenantId: shop.tenantId,
          planPriceId: shop.from.id,
          priceMoveToId: shop.moveToId,
        },
        data: { priceMoveToId: to.id, priceMoveAt: movesAt },
      });
      if (claimed.count === 0) continue;
      try {
        await this.emails.toAdmins(shop.tenantId, 'billing_price_change', {
          planName: plan.name,
          currency: to.currency,
          interval: to.interval,
          from: shop.from.amount,
          to: to.amount,
          movesAt: movesAt.toISOString(),
        });
        started++;
      } catch (error) {
        failed++;
        await this.prisma.subscription.updateMany({
          where: { tenantId: shop.tenantId, priceMoveToId: to.id },
          data: { priceMoveToId: shop.moveToId, priceMoveAt: shop.moveAt },
        });
        this.logger.error(
          {
            event: 'price_move_notice_failed',
            tenantId: shop.tenantId,
            planKey,
            error: getErrorMessage(error),
          },
          getErrorStack(error),
        );
      }
    }
    this.logger.log({
      event: 'price_moves_started',
      planKey,
      started,
      failed,
      movesAt: movesAt.toISOString(),
    });
    return { started, movesAt: movesAt.toISOString() };
  }

  /** The shops whose notice is over (the hourly clock) */
  async due(now: Date): Promise<string[]> {
    const rows = await this.prisma.subscription.findMany({
      where: { priceMoveToId: { not: null }, priceMoveAt: { lte: now } },
      select: { tenantId: true },
    });
    return rows.map((row) => row.tenantId);
  }

  /**
   * Put the shop's Stripe subscription on the price it was told of. A shop that meanwhile
   * stopped paying, changed plan or interval, or already pays that price has its move
   * dropped instead.
   */
  async move(tenantId: string): Promise<boolean> {
    const row = await this.prisma.subscription.findUnique({
      where: { tenantId },
      include: { priceMoveTo: true },
    });
    const to = row?.priceMoveTo;
    if (!row || !to) return false;
    const stillFits =
      row.stripeSubscriptionId !== null &&
      PAYING_STATES.includes(row.state) &&
      row.planPriceId !== to.id &&
      to.planKey === row.planKey &&
      to.currency === row.currency &&
      to.interval === row.interval;
    if (!stillFits || !row.stripeSubscriptionId) {
      await this.prisma.subscription.updateMany({
        where: { tenantId, priceMoveToId: to.id },
        data: { priceMoveToId: null, priceMoveAt: null },
      });
      this.logger.log({
        event: 'price_move_dropped',
        tenantId,
        planPriceId: to.id,
      });
      return false;
    }
    const price = await this.catalog.payable(to);
    const current = await this.account.api.subscriptions.retrieve(
      row.stripeSubscriptionId,
    );
    const item = itemOf(current);
    if (!item) throw new Error('The Stripe subscription has no item');
    const moved =
      item.priceId === price.stripePriceId
        ? current
        : await this.account.api.subscriptions.update(current.id, {
            items: [{ id: item.itemId, price: price.stripePriceId }],
            // The period paid stays as paid; the new amount from the next renewal
            proration_behavior: 'none',
            metadata: { tenantId },
          });
    await this.subscriptions.syncFromStripe(moved);
    this.logger.log({
      event: 'price_moved',
      tenantId,
      from: row.planPriceId,
      to: to.id,
      amount: to.amount,
      currency: to.currency,
      interval: to.interval,
    });
    return true;
  }

  /** Paying shops on the plan whose price is not their current one (internal: uncapped) */
  private async onEarlierPrices(planKey: string) {
    const [rows, current] = await Promise.all([
      this.prisma.subscription.findMany({
        where: {
          planKey,
          stripeSubscriptionId: { not: null },
          state: { in: PAYING_STATES },
          planPriceId: { not: null },
        },
        select: {
          tenantId: true,
          tenant: { select: { name: true } },
          planPrice: true,
          priceMoveToId: true,
          priceMoveAt: true,
        },
        orderBy: [{ tenant: { name: 'asc' } }, { tenantId: 'asc' }],
      }),
      this.prisma.planPrice.findMany({ where: { planKey, current: true } }),
    ]);
    return rows.flatMap((row) => {
      const from = row.planPrice;
      if (!from) return [];
      const to = targetPrice(row.tenantId, from, current);
      if (to?.id === from.id) return [];
      return [
        {
          tenantId: row.tenantId,
          name: row.tenant.name,
          from,
          to,
          moveToId: row.priceMoveToId,
          moveAt: row.priceMoveAt,
        },
      ];
    });
  }

  private async findPlan(planKey: string) {
    const plan = await this.prisma.plan.findUnique({
      where: { key: planKey },
      select: { name: true },
    });
    if (!plan) throw new NotFoundException(`No plan ${planKey}`);
    return plan;
  }
}
