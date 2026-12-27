import type { PrismaService } from '@app/shared';
import type { StripeAccount } from '../stripe/stripe-account';
import {
  OwnerBillingService,
  firstIncomeMonth,
  foldIncome,
} from './owner-billing.service';

const shopRow = (over: Record<string, unknown> = {}) => ({
  tenantId: 't1',
  tenant: { name: 'Shop One' },
  plan: { name: 'Chat' },
  planPrice: {
    currency: 'SEK',
    interval: 'month',
    amount: 49500,
    tenantId: null,
  },
  ...over,
});

describe('foldIncome', () => {
  it('puts plans and packs of one month and currency on one line', () => {
    expect(
      foldIncome([
        {
          month: '2026-12',
          currency: 'SEK',
          kind: 'plan',
          amountPaid: 123750n,
          refunded: 0n,
          tax: 24750n,
          payments: 2n,
        },
        {
          month: '2026-12',
          currency: 'SEK',
          kind: 'pack',
          amountPaid: 18625n,
          refunded: 0n,
          tax: 3725n,
          payments: 1n,
        },
        {
          month: '2026-12',
          currency: 'EUR',
          kind: 'plan',
          amountPaid: 5625n,
          refunded: 0n,
          tax: 1125n,
          payments: 1n,
        },
        {
          month: '2026-11',
          currency: 'SEK',
          kind: 'plan',
          amountPaid: 61875n,
          // Refunded in full: the query already took its VAT off
          refunded: 61875n,
          tax: 0n,
          payments: 1n,
        },
      ]),
    ).toEqual([
      {
        month: '2026-12',
        currency: 'SEK',
        plans: 123750,
        packs: 18625,
        refunded: 0,
        tax: 28475,
        payments: 3,
      },
      {
        month: '2026-12',
        currency: 'EUR',
        plans: 5625,
        packs: 0,
        refunded: 0,
        tax: 1125,
        payments: 1,
      },
      {
        month: '2026-11',
        currency: 'SEK',
        plans: 61875,
        packs: 0,
        refunded: 61875,
        tax: 0,
        payments: 1,
      },
    ]);
  });
});

describe('firstIncomeMonth', () => {
  it('is the start of the month eleven months back, on the shop’s clock', () => {
    // Midnight on 1 January 2026 in Sweden (UTC+1)
    expect(
      firstIncomeMonth(new Date('2026-12-27T23:30:00Z')).toISOString(),
    ).toBe('2025-12-31T23:00:00.000Z');
    // 28 February 23:30 UTC is already 1 March in Sweden: back to April (summer time, UTC+2)
    expect(
      firstIncomeMonth(new Date('2027-02-28T23:30:00Z')).toISOString(),
    ).toBe('2026-03-31T22:00:00.000Z');
  });
});

describe('OwnerBillingService', () => {
  const prisma = {
    $queryRaw: jest.fn(),
    $transaction: jest.fn((calls: Promise<unknown>[]) => Promise.all(calls)),
    subscription: {
      groupBy: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    billingSettings: { findUniqueOrThrow: jest.fn() },
  };
  const account = { mode: 'test' };
  const service = new OwnerBillingService(
    prisma as unknown as PrismaService,
    account as unknown as StripeAccount,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.billingSettings.findUniqueOrThrow.mockResolvedValue({
      graceDays: 7,
    });
  });

  it('answers income, recurring income, every state, failing with its grace end, and cancelling', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          month: '2026-12',
          currency: 'SEK',
          kind: 'plan',
          amountPaid: 61875n,
          refunded: 0n,
          tax: 12375n,
          payments: 1n,
        },
      ])
      .mockResolvedValueOnce([
        { currency: 'SEK', monthly: 4949.5, subscriptions: 2n },
      ]);
    prisma.subscription.groupBy.mockResolvedValue([
      { state: 'active', _count: 2 },
      { state: 'past_due', _count: 1 },
    ]);
    prisma.subscription.findMany
      .mockResolvedValueOnce([
        shopRow({ pastDueSince: new Date('2026-12-20T10:00:00Z') }),
      ])
      .mockResolvedValueOnce([
        shopRow({
          tenantId: 't2',
          currentPeriodEnd: new Date('2027-01-05T00:00:00Z'),
        }),
      ]);
    const billing = await service.overview(new Date('2026-12-27T12:00:00Z'));
    expect(billing.payments).toBe('test');
    expect(billing.income).toEqual([
      {
        month: '2026-12',
        currency: 'SEK',
        plans: 61875,
        packs: 0,
        refunded: 0,
        tax: 12375,
        payments: 1,
      },
    ]);
    expect(billing.recurring).toEqual([
      { currency: 'SEK', monthly: 4950, subscriptions: 2 },
    ]);
    expect(billing.states).toEqual([
      { state: 'pending', shops: 0 },
      { state: 'trialing', shops: 0 },
      { state: 'active', shops: 2 },
      { state: 'past_due', shops: 1 },
      { state: 'ended', shops: 0 },
      { state: 'free', shops: 0 },
    ]);
    expect(billing.failing).toEqual([
      {
        tenantId: 't1',
        name: 'Shop One',
        plan: 'Chat',
        price: { currency: 'SEK', interval: 'month', amount: 49500 },
        since: '2026-12-20T10:00:00.000Z',
        graceEndsAt: '2026-12-27T10:00:00.000Z',
      },
    ]);
    expect(billing.cancelling).toEqual([
      expect.objectContaining({
        tenantId: 't2',
        periodEnd: '2027-01-05T00:00:00.000Z',
      }),
    ]);
  });

  it('lists shops with a running Stripe subscription by name, with whether they pay their own price', async () => {
    prisma.subscription.findMany.mockResolvedValue([
      shopRow({
        state: 'active',
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        trialEndsAt: null,
        planPrice: {
          currency: 'SEK',
          interval: 'month',
          amount: 9900,
          tenantId: 't1',
        },
      }),
    ]);
    prisma.subscription.count.mockResolvedValue(1);
    const page = await service.paying({ page: 1, limit: 20, search: 'shop' });
    expect(prisma.subscription.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          stripeSubscriptionId: { not: null },
          state: { in: ['trialing', 'active', 'past_due'] },
          tenant: { name: { contains: 'shop', mode: 'insensitive' } },
        },
        orderBy: [{ tenant: { name: 'asc' } }, { tenantId: 'asc' }],
      }),
    );
    expect(page.data[0]).toMatchObject({
      name: 'Shop One',
      ownPrice: true,
      state: 'active',
    });
    expect(page.meta.total).toBe(1);
  });
});
