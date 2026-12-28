import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import type { PlanPrice } from '@prisma/client';
import type { StripeAccount } from '../stripe/stripe-account';
import type { StripeCatalogService } from '../stripe/stripe-catalog.service';
import type { BillingSettingsService } from '../plans/billing-settings.service';
import type { BillingEmailsService } from '../subscriptions/billing-emails.service';
import type { SubscriptionService } from '../subscriptions/subscription.service';
import { PriceMoveService, targetPrice } from './price-move.service';

const price = (overrides: Partial<PlanPrice>): PlanPrice => ({
  id: 'pp',
  planKey: 'chat',
  currency: 'SEK',
  interval: 'month',
  amount: 49500,
  stripePriceId: null,
  current: true,
  tenantId: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  ...overrides,
});

const oldMonth = price({ id: 'pp_old', amount: 39500, current: false });
const newMonth = price({ id: 'pp_new', amount: 49500 });
const newYear = price({ id: 'pp_year', interval: 'year', amount: 495000 });
const ownMonth = price({ id: 'pp_own', amount: 29500, tenantId: 't3' });

describe('targetPrice', () => {
  const current = [newMonth, newYear, ownMonth];
  it("is the shop's own current price in its slot, else the plan's", () => {
    expect(targetPrice('t1', oldMonth, current)?.id).toBe('pp_new');
    expect(targetPrice('t3', oldMonth, current)?.id).toBe('pp_own');
    expect(targetPrice('t3', newYear, current)?.id).toBe('pp_year');
  });
  it('is null when the plan has no current price in that currency', () => {
    expect(
      targetPrice('t1', { currency: 'EUR', interval: 'month' }, current),
    ).toBeNull();
  });
});

describe('PriceMoveService', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  const in30Days = '2027-02-09T12:00:00.000Z';
  const prisma = {
    plan: { findUnique: jest.fn() },
    planPrice: { findMany: jest.fn() },
    subscription: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const stripe = { subscriptions: { retrieve: jest.fn(), update: jest.fn() } };
  const catalog = { payable: jest.fn() };
  const subscriptions = { syncFromStripe: jest.fn() };
  const emails = { toAdmins: jest.fn() };
  const settings = { priceNoticeDays: jest.fn().mockResolvedValue(30) };
  const service = new PriceMoveService(
    prisma as unknown as PrismaService,
    { api: stripe } as unknown as StripeAccount,
    catalog as unknown as StripeCatalogService,
    subscriptions as unknown as SubscriptionService,
    emails as unknown as BillingEmailsService,
    settings as unknown as BillingSettingsService,
  );
  const paying = (
    tenantId: string,
    planPrice: PlanPrice,
    moveTo: string | null = null,
  ) => ({
    tenantId,
    tenant: { name: `Shop ${tenantId}` },
    planPrice,
    priceMoveToId: moveTo,
    priceMoveAt: moveTo ? new Date(in30Days) : null,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.plan.findUnique.mockResolvedValue({ name: 'Chat' });
    prisma.planPrice.findMany.mockResolvedValue([newMonth, newYear, ownMonth]);
    prisma.subscription.findMany.mockResolvedValue([
      paying('t1', oldMonth),
      paying('t2', newMonth),
      paying('t3', newMonth),
      paying('t4', oldMonth, 'pp_new'),
      paying('t5', price({ id: 'pp_eur', currency: 'EUR', current: false })),
    ]);
    prisma.subscription.updateMany.mockResolvedValue({ count: 1 });
    emails.toAdmins.mockResolvedValue(undefined);
  });

  describe('list', () => {
    it('lists paying shops whose price is not their current one, told or not', async () => {
      const moves = await service.list('chat');
      expect(prisma.subscription.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            planKey: 'chat',
            stripeSubscriptionId: { not: null },
            state: { in: ['trialing', 'active', 'past_due'] },
            planPriceId: { not: null },
          },
        }),
      );
      expect(moves.noticeDays).toBe(30);
      expect(
        moves.shops.map((s) => [
          s.tenantId,
          s.to?.amount ?? null,
          s.ownPrice,
          s.movesAt,
        ]),
      ).toEqual([
        ['t1', 49500, false, null],
        // A shop given its own price pays the plan's now: it moves to its own
        ['t3', 29500, true, null],
        ['t4', 49500, false, in30Days],
        // No current EUR price: nothing to move to
        ['t5', null, false, null],
      ]);
    });

    it('is a 404 for an unknown plan', async () => {
      prisma.plan.findUnique.mockResolvedValue(null);
      await expect(service.list('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('start', () => {
    it('tells each shop not told yet and moves it in 30 days', async () => {
      await expect(service.start('chat', now)).resolves.toEqual({
        started: 2,
        movesAt: in30Days,
      });
      expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
        where: { tenantId: 't1', planPriceId: 'pp_old', priceMoveToId: null },
        data: { priceMoveToId: 'pp_new', priceMoveAt: new Date(in30Days) },
      });
      expect(prisma.subscription.updateMany).toHaveBeenCalledTimes(2);
      expect(emails.toAdmins).toHaveBeenCalledWith(
        't1',
        'billing_price_change',
        {
          planName: 'Chat',
          currency: 'SEK',
          interval: 'month',
          from: 39500,
          to: 49500,
          movesAt: in30Days,
        },
      );
      expect(emails.toAdmins).toHaveBeenCalledWith(
        't3',
        'billing_price_change',
        expect.objectContaining({ from: 49500, to: 29500 }),
      );
    });

    it('moves after the notice period of Billing settings', async () => {
      settings.priceNoticeDays.mockResolvedValueOnce(14);
      await expect(service.start('chat', now)).resolves.toMatchObject({
        movesAt: '2027-01-24T12:00:00.000Z',
      });
    });

    it('sends nothing for a shop that changed meanwhile', async () => {
      prisma.subscription.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.start('chat', now)).resolves.toMatchObject({
        started: 0,
      });
      expect(emails.toAdmins).not.toHaveBeenCalled();
    });

    it('undoes the move when its email cannot be queued, so nobody moves without notice', async () => {
      emails.toAdmins.mockRejectedValueOnce(new Error('redis down'));
      await expect(service.start('chat', now)).resolves.toMatchObject({
        started: 1,
      });
      expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
        where: { tenantId: 't1', priceMoveToId: 'pp_new' },
        data: { priceMoveToId: null, priceMoveAt: null },
      });
    });
  });

  describe('move', () => {
    const row = {
      tenantId: 't1',
      planKey: 'chat',
      state: 'active',
      currency: 'SEK',
      interval: 'month',
      planPriceId: 'pp_old',
      stripeSubscriptionId: 'sub_1',
      priceMoveTo: newMonth,
    };
    const current = {
      id: 'sub_1',
      items: {
        data: [
          { id: 'si_1', price: { id: 'price_old' }, current_period_end: 1 },
        ],
      },
    };

    beforeEach(() => {
      prisma.subscription.findUnique.mockResolvedValue(row);
      catalog.payable.mockResolvedValue({
        ...newMonth,
        stripePriceId: 'price_new',
      });
      stripe.subscriptions.retrieve.mockResolvedValue(current);
      stripe.subscriptions.update.mockResolvedValue({
        id: 'sub_1',
        moved: true,
      });
    });

    it("puts Stripe's subscription on the new price from the next renewal", async () => {
      await expect(service.move('t1')).resolves.toBe(true);
      expect(stripe.subscriptions.update).toHaveBeenCalledWith('sub_1', {
        items: [{ id: 'si_1', price: 'price_new' }],
        proration_behavior: 'none',
        metadata: { tenantId: 't1' },
      });
      expect(subscriptions.syncFromStripe).toHaveBeenCalledWith({
        id: 'sub_1',
        moved: true,
      });
    });

    it('drops the move of a shop that stopped paying or changed interval', async () => {
      for (const changed of [
        { state: 'ended' },
        { stripeSubscriptionId: null },
        { interval: 'year' },
        { planKey: 'chat_pro' },
        { planPriceId: 'pp_new' },
      ]) {
        prisma.subscription.findUnique.mockResolvedValue({
          ...row,
          ...changed,
        });
        await expect(service.move('t1')).resolves.toBe(false);
      }
      expect(stripe.subscriptions.update).not.toHaveBeenCalled();
      expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
        where: { tenantId: 't1', priceMoveToId: 'pp_new' },
        data: { priceMoveToId: null, priceMoveAt: null },
      });
    });

    it('only syncs a subscription already on the new price', async () => {
      stripe.subscriptions.retrieve.mockResolvedValue({
        ...current,
        items: {
          data: [
            { id: 'si_1', price: { id: 'price_new' }, current_period_end: 1 },
          ],
        },
      });
      await service.move('t1');
      expect(stripe.subscriptions.update).not.toHaveBeenCalled();
      expect(subscriptions.syncFromStripe).toHaveBeenCalled();
    });
  });
});
