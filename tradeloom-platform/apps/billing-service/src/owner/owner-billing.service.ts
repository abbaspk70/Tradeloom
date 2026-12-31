import { Injectable } from '@nestjs/common';
import {
  MAX_LIST_RESULTS,
  PrismaService,
  SHOP_TIME_ZONE,
  SubscriptionStateValues,
  addMonths,
  capped,
  pageArgs,
  shopMonth,
  shopMonthStart,
  toPage,
} from '@app/shared';
import type {
  BillingCurrency,
  OwnerBilling,
  OwnerPayingPage,
  OwnerPayingQuery,
  PaymentKind,
} from '@app/shared';
import { Prisma } from '@prisma/client';
import { StripeAccount } from '../stripe/stripe-account';
import { PAYING_STATES } from '../subscriptions/plan-grants';

// The owner's Billing screen (docs/design/billing.md § 1, B6c), for Tradeloom's operator
// only (super admin, checked at the gateway). Read-only: income from the paid invoices
// Stripe reported (Payment), and the subscriptions as Stripe last told us.

/** Months of income shown, this one included */
export const INCOME_MONTHS = 12;

const billingShopSelect = {
  tenantId: true,
  tenant: { select: { name: true } },
  plan: { select: { name: true } },
  planPrice: {
    select: { currency: true, interval: true, amount: true, tenantId: true },
  },
} satisfies Prisma.SubscriptionSelect;
type BillingShopRow = Prisma.SubscriptionGetPayload<{
  select: typeof billingShopSelect;
}>;

interface IncomeRow {
  month: string;
  currency: BillingCurrency;
  kind: PaymentKind;
  amountPaid: bigint;
  refunded: bigint;
  tax: bigint;
  payments: bigint;
}

interface RecurringRow {
  currency: BillingCurrency;
  monthly: bigint;
  subscriptions: bigint;
}

@Injectable()
export class OwnerBillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
  ) {}

  async overview(now: Date = new Date()): Promise<OwnerBilling> {
    const [incomeRows, recurringRows, states, failing, cancelling, settings] =
      await Promise.all([
        this.incomeRows(firstIncomeMonth(now)),
        this.recurringRows(),
        this.prisma.subscription.groupBy({
          by: ['state'],
          // Demos are not shops yet (go-to-market.md M3)
          where: { tenant: { is: { demoUntil: null } } },
          _count: true,
        }),
        this.prisma.subscription.findMany({
          where: { state: 'past_due' },
          select: { ...billingShopSelect, pastDueSince: true },
          orderBy: [{ pastDueSince: 'asc' }, { tenantId: 'asc' }],
          take: MAX_LIST_RESULTS,
        }),
        this.prisma.subscription.findMany({
          where: { cancelAtPeriodEnd: true, state: { in: PAYING_STATES } },
          select: { ...billingShopSelect, currentPeriodEnd: true },
          orderBy: [{ currentPeriodEnd: 'asc' }, { tenantId: 'asc' }],
          take: MAX_LIST_RESULTS,
        }),
        this.prisma.billingSettings.findUniqueOrThrow({
          where: { id: 1 },
          select: { graceDays: true },
        }),
      ]);
    const counts = new Map(states.map((row) => [row.state, row._count]));
    return {
      payments: this.account.mode,
      income: foldIncome(incomeRows),
      recurring: recurringRows.map((row) => ({
        currency: row.currency,
        monthly: Number(row.monthly),
        subscriptions: Number(row.subscriptions),
      })),
      states: SubscriptionStateValues.map((state) => ({
        state,
        shops: counts.get(state) ?? 0,
      })),
      failing: capped(failing, 'ownerBilling.failing').map((row) => ({
        ...toBillingShop(row),
        since: row.pastDueSince?.toISOString() ?? null,
        graceEndsAt: row.pastDueSince
          ? addDays(row.pastDueSince, settings.graceDays).toISOString()
          : null,
      })),
      cancelling: capped(cancelling, 'ownerBilling.cancelling').map((row) => ({
        ...toBillingShop(row),
        periodEnd: row.currentPeriodEnd?.toISOString() ?? null,
      })),
    };
  }

  /** Who pays what: every shop with a running Stripe subscription, by name */
  async paying(query: OwnerPayingQuery): Promise<OwnerPayingPage> {
    const where: Prisma.SubscriptionWhereInput = {
      stripeSubscriptionId: { not: null },
      state: { in: PAYING_STATES },
      ...(query.search && {
        tenant: { name: { contains: query.search, mode: 'insensitive' } },
      }),
    };
    const select = {
      ...billingShopSelect,
      state: true,
      currentPeriodEnd: true,
      cancelAtPeriodEnd: true,
      trialEndsAt: true,
    } satisfies Prisma.SubscriptionSelect;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.subscription.findMany({
        where,
        select,
        orderBy: [{ tenant: { name: 'asc' } }, { tenantId: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.subscription.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        ...toBillingShop(row),
        state: row.state,
        ownPrice: row.planPrice?.tenantId != null,
        currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
        cancelAtPeriodEnd: row.cancelAtPeriodEnd,
        trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
      })),
      total,
      query,
    );
  }

  /** Paid per month (the shop's clock, SHOP_TIME_ZONE), currency and kind since `since`; refunds and their VAT taken off */
  private incomeRows(since: Date): Promise<IncomeRow[]> {
    return this.prisma.$queryRaw<IncomeRow[]>`
      SELECT to_char(("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE ${SHOP_TIME_ZONE}, 'YYYY-MM') AS "month",
             "currency", "kind",
             sum("amountPaid") AS "amountPaid", sum("refunded") AS "refunded",
             sum("tax" - "refundedTax") AS "tax",
             count(*) AS "payments"
      FROM "Payment"
      WHERE "paidAt" >= ${since}
      GROUP BY 1, 2, 3
      ORDER BY 1 DESC, 2`;
  }

  /** What paying subscriptions bring a month per currency, excl. VAT: summed exactly (numeric), rounded once to minor units */
  private recurringRows(): Promise<RecurringRow[]> {
    return this.prisma.$queryRaw<RecurringRow[]>`
      SELECT p."currency",
             round(sum(CASE WHEN p."interval" = 'year' THEN p."amount" / 12.0
                            ELSE p."amount" END))::bigint AS "monthly",
             count(*) AS "subscriptions"
      FROM "Subscription" s
      JOIN "PlanPrice" p ON p."id" = s."planPriceId"
      WHERE s."stripeSubscriptionId" IS NOT NULL
        AND s."state" IN ('active', 'past_due')
      GROUP BY p."currency"
      ORDER BY p."currency"`;
  }
}

/** The moment the oldest month shown starts, on the shop's clock */
export function firstIncomeMonth(now: Date): Date {
  return shopMonthStart(addMonths(shopMonth(now), -(INCOME_MONTHS - 1)));
}

/** One line per month and currency, plans and packs side by side */
export function foldIncome(rows: IncomeRow[]): OwnerBilling['income'] {
  const lines = new Map<string, OwnerBilling['income'][number]>();
  for (const row of rows) {
    const key = `${row.month}|${row.currency}`;
    const line = lines.get(key) ?? {
      month: row.month,
      currency: row.currency,
      plans: 0,
      packs: 0,
      refunded: 0,
      tax: 0,
      payments: 0,
    };
    const paid = Number(row.amountPaid);
    if (row.kind === 'plan') line.plans += paid;
    else line.packs += paid;
    line.refunded += Number(row.refunded);
    line.tax += Number(row.tax);
    line.payments += Number(row.payments);
    lines.set(key, line);
  }
  return [...lines.values()];
}

const toBillingShop = (row: BillingShopRow) => ({
  tenantId: row.tenantId,
  name: row.tenant.name,
  plan: row.plan.name,
  price: row.planPrice
    ? {
        currency: row.planPrice.currency,
        interval: row.planPrice.interval,
        amount: row.planPrice.amount,
      }
    : null,
});

const addDays = (at: Date, days: number) =>
  new Date(at.getTime() + days * 24 * 60 * 60 * 1000);
