import type { PrismaService } from '@app/shared';
import type Stripe from 'stripe';
import type { BillingEmailsService } from './billing-emails.service';
import type { StripeAccount } from '../stripe/stripe-account';
import { SubscriptionService } from './subscription.service';

const plans = {
  chat: {
    key: 'chat',
    name: 'Chat',
    features: ['chat'],
    monthlyMessages: 1000,
  },
  tradeloom: {
    key: 'tradeloom',
    name: 'Tradeloom',
    features: ['chat', 'catalog', 'store_sync', 'trade_in'],
    monthlyMessages: 5000,
  },
};
const reviewer = { reviewerId: 'op', reviewerTenantId: 'own' };
// A subscription without its own deal
const noDeal = { dealMessages: null, dealFeatures: [], dealNote: null };

describe('SubscriptionService', () => {
  const tx = {
    subscription: {
      update: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    tenant: { update: jest.fn() },
    stripeEvent: { createMany: jest.fn() },
    planPrice: {
      updateMany: jest.fn(),
      findMany: jest.fn(),
      createMany: jest.fn(),
    },
  };
  const prisma = {
    plan: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
    },
    subscription: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
    },
    billingSettings: { findUniqueOrThrow: jest.fn() },
    retentionSettings: { findUniqueOrThrow: jest.fn() },
    planPrice: { findUnique: jest.fn() },
    tenant: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const account = { mode: 'test' as 'off' | 'test' | 'live' };
  const emails = { toAdmins: jest.fn() };
  const service = new SubscriptionService(
    prisma as unknown as PrismaService,
    account as unknown as StripeAccount,
    emails as unknown as BillingEmailsService,
  );
  const now = new Date('2027-01-10T12:00:00Z');
  // The shop's current own prices, as the subscription's select reads them
  let ownPlanPrices: {
    planKey: string;
    currency: 'SEK' | 'EUR';
    interval: 'month' | 'year';
    amount: number;
  }[] = [];
  const byKey = ({ where }: { where: { key: string } }) =>
    Promise.resolve(plans[where.key as keyof typeof plans] ?? null);

  beforeEach(() => {
    jest.clearAllMocks();
    account.mode = 'test';
    prisma.billingSettings.findUniqueOrThrow.mockResolvedValue({
      trialDays: 14,
      trialMessages: 200,
      graceDays: 7,
    });
    // Ended shops kept (the operator set no period)
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue({
      endedShopMonths: null,
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    });
    prisma.plan.findUnique.mockImplementation(byKey);
    prisma.plan.findUniqueOrThrow.mockImplementation(byKey);
    prisma.plan.findMany.mockResolvedValue(Object.values(plans));
    prisma.subscription.upsert.mockImplementation(
      ({ create }: { create: object }) =>
        Promise.resolve({ ...noDeal, ...create }),
    );
    tx.subscription.update.mockImplementation(({ data }: { data: object }) =>
      Promise.resolve({
        tenantId: 't1',
        planKey: 'chat',
        state: 'free',
        plan: { name: 'Chat' },
        tenant: { ownPlanPrices },
        ...noDeal,
        ...data,
      }),
    );
    ownPlanPrices = [];
    tx.planPrice.updateMany.mockResolvedValue({ count: 0 });
    tx.planPrice.findMany.mockResolvedValue([]);
    tx.stripeEvent.createMany.mockResolvedValue({ count: 1 });
  });

  describe('signedUp', () => {
    it('makes the pending subscription on the plan asked for', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.tenant.findUniqueOrThrow.mockResolvedValue({
        approval: 'pending',
        features: ['chat'],
      });
      await service.signedUp('t1', 'chat');
      expect(prisma.subscription.upsert).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        create: { tenantId: 't1', planKey: 'chat', state: 'pending' },
        update: {},
      });
    });

    it('leaves an existing subscription alone (the same event twice)', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'free',
      });
      await service.signedUp('t1', 'tradeloom');
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });
  });

  describe('demos', () => {
    it('makes a demo free on the Demo plan', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.tenant.findUniqueOrThrow.mockResolvedValue({
        approval: 'approved',
        features: ['chat'],
      });
      await service.demoCreated('t1');
      expect(prisma.subscription.upsert).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        create: { tenantId: 't1', planKey: 'demo', state: 'free' },
        update: {},
      });
    });

    it('holds the hand-over’s plan pending, only while the shop is a demo', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'demo',
        state: 'free',
        ...noDeal,
      });
      prisma.subscription.updateMany.mockResolvedValue({ count: 1 });
      await service.demoPlanChosen('t1', 'chat');
      expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
        where: { tenantId: 't1', tenant: { is: { demoUntil: { not: null } } } },
        data: { planKey: 'chat', state: 'pending' },
      });
    });

    it('ignores a plan deleted since the hand-over', async () => {
      await service.demoPlanChosen('t1', 'gone');
      expect(prisma.subscription.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('approved', () => {
    const pending = {
      tenantId: 't1',
      planKey: 'chat',
      state: 'pending',
      ...noDeal,
    };

    it("starts a pending shop's trial: the plan's features, the trial's messages", async () => {
      prisma.subscription.findUnique.mockResolvedValue(pending);
      await service.approved('t1', now);
      expect(tx.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        data: {
          state: 'trialing',
          trialEndsAt: new Date('2027-01-24T12:00:00Z'),
        },
      });
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { features: ['chat'], chatMessages: 200, chatContactOnly: false },
      });
    });

    it('makes the shop free on its plan while payments are off (a trial could not be paid)', async () => {
      account.mode = 'off';
      prisma.subscription.findUnique.mockResolvedValue(pending);
      await service.approved('t1', now);
      expect(tx.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        data: { state: 'free', trialEndsAt: null },
      });
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          features: ['chat'],
          chatMessages: 1000,
          chatContactOnly: false,
        },
      });
    });

    it('makes the shop free when trials are 0 days', async () => {
      prisma.billingSettings.findUniqueOrThrow.mockResolvedValue({
        trialDays: 0,
        trialMessages: 200,
        graceDays: 7,
      });
      prisma.subscription.findUnique.mockResolvedValue(pending);
      await service.approved('t1', now);
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { state: 'free', trialEndsAt: null },
        }),
      );
    });

    it('does nothing for a subscription already started (approved twice)', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'free',
      });
      await service.approved('t1');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('makes a lost signup’s subscription from the plan the shop’s features are, and still starts its trial', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.tenant.findUniqueOrThrow.mockResolvedValue({
        approval: 'approved',
        features: ['chat'],
      });
      await service.approved('t1', now);
      expect(prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: { tenantId: 't1', planKey: 'chat', state: 'pending' },
        }),
      );
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ state: 'trialing' }) as object,
        }),
      );
    });
  });

  describe('setPlan', () => {
    beforeEach(() => {
      prisma.tenant.findUnique.mockResolvedValue({ id: 't1' });
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'tradeloom',
        state: 'free',
        stripeSubscriptionId: null,
        ...noDeal,
      });
    });

    it('moves the shop to the plan and gives it the plan’s features and allowance', async () => {
      const plan = await service.setPlan('t1', reviewer, { plan: 'chat' });
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: 't1' },
          data: { planKey: 'chat' },
        }),
      );
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          features: ['chat'],
          chatMessages: 1000,
          chatContactOnly: false,
        },
      });
      expect(plan).toEqual({
        key: 'chat',
        name: 'Chat',
        state: 'free',
        deal: null,
      });
    });

    it('makes a shop in a trial free on the plan', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'trialing',
        stripeSubscriptionId: null,
        ...noDeal,
      });
      await service.setPlan('t1', reviewer, { plan: 'chat', free: true });
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { planKey: 'chat', state: 'free', endedAt: null },
        }),
      );
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          features: ['chat'],
          chatMessages: 1000,
          chatContactOnly: false,
        },
      });
    });

    it("gives the shop its own deal: messages and features over the plan's", async () => {
      const plan = await service.setPlan('t1', reviewer, {
        plan: 'chat',
        deal: {
          messages: 9000,
          features: ['chat', 'catalog'],
          note: ' Pilot ',
          prices: [],
        },
      });
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            planKey: 'chat',
            dealMessages: 9000,
            dealFeatures: ['chat', 'catalog'],
            dealNote: ' Pilot ',
          },
        }),
      );
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          features: ['chat', 'catalog'],
          chatMessages: 9000,
          chatContactOnly: false,
        },
      });
      expect(plan.deal).toEqual({
        messages: 9000,
        features: ['chat', 'catalog'],
        note: ' Pilot ',
        prices: [],
      });
    });

    it('gives the shop its own price on the plan, in the same transaction', async () => {
      ownPlanPrices = [
        { planKey: 'chat', currency: 'SEK', interval: 'month', amount: 9900 },
        { planKey: 'chat_pro', currency: 'SEK', interval: 'month', amount: 1 },
      ];
      const plan = await service.setPlan('t1', reviewer, {
        plan: 'chat',
        deal: {
          messages: null,
          features: [],
          note: null,
          prices: [{ currency: 'SEK', interval: 'month', amount: 9900 }],
        },
      });
      expect(tx.planPrice.createMany).toHaveBeenCalledWith({
        data: [
          {
            currency: 'SEK',
            interval: 'month',
            amount: 9900,
            planKey: 'chat',
            tenantId: 't1',
            current: true,
          },
        ],
      });
      // Only the plan's own prices are the deal's: another plan's are not shown
      expect(plan.deal).toEqual({
        messages: null,
        features: [],
        note: null,
        prices: [{ currency: 'SEK', interval: 'month', amount: 9900 }],
      });
    });

    it('removes the deal with null', async () => {
      await service.setPlan('t1', reviewer, { plan: 'chat', deal: null });
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            planKey: 'chat',
            dealMessages: null,
            dealFeatures: [],
            dealNote: null,
          },
        }),
      );
    });

    it('refuses free for a shop waiting for approval (400)', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'pending',
        stripeSubscriptionId: null,
        ...noDeal,
      });
      await expect(
        service.setPlan('t1', reviewer, { plan: 'chat', free: true }),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('keeps the trial’s messages for a shop in a trial', async () => {
      tx.subscription.update.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'trialing',
        plan: { name: 'Chat' },
        tenant: { ownPlanPrices: [] },
        ...noDeal,
      });
      await service.setPlan('t1', reviewer, { plan: 'chat' });
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { features: ['chat'], chatMessages: 200, chatContactOnly: false },
      });
    });

    it('changes only the plan of an ended shop (it holds no features)', async () => {
      tx.subscription.update.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'ended',
        plan: { name: 'Chat' },
        tenant: { ownPlanPrices: [] },
        ...noDeal,
      });
      await service.setPlan('t1', reviewer, { plan: 'chat' });
      expect(tx.tenant.update).not.toHaveBeenCalled();
    });

    it("refuses the operator's own shop (400), an unknown shop (404) and plan (400)", async () => {
      await expect(
        service.setPlan('own', reviewer, { plan: 'chat' }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.setPlan('t1', reviewer, { plan: 'nope' }),
      ).rejects.toMatchObject({ status: 400 });
      prisma.tenant.findUnique.mockResolvedValue(null);
      await expect(
        service.setPlan('t9', reviewer, { plan: 'chat' }),
      ).rejects.toMatchObject({ status: 404 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses a plan change or free for a shop paying through Stripe, but sets its deal', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'active',
        stripeSubscriptionId: 'sub_1',
        ...noDeal,
      });
      await expect(
        service.setPlan('t1', reviewer, { plan: 'tradeloom' }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        service.setPlan('t1', reviewer, { plan: 'chat', free: true }),
      ).rejects.toMatchObject({ status: 409 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      await service.setPlan('t1', reviewer, {
        plan: 'chat',
        deal: { messages: 2000, features: [], note: null, prices: [] },
      });
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          features: ['chat'],
          chatMessages: 2000,
          chatContactOnly: false,
        },
      });
    });
  });

  describe('syncFromStripe', () => {
    const row = {
      tenantId: 't1',
      planKey: 'chat',
      state: 'free',
      stripeCustomerId: 'cus_1',
      stripeSubscriptionId: null,
      ...noDeal,
    };
    const stripeSub = (overrides: object = {}) =>
      ({
        id: 'sub_1',
        customer: 'cus_1',
        status: 'active',
        cancel_at_period_end: false,
        cancel_at: null,
        metadata: { tenantId: 't1' },
        items: {
          data: [
            {
              id: 'si_1',
              price: { id: 'price_tl' },
              current_period_end: 1_800_000_000,
            },
          ],
        },
        ...overrides,
      }) as unknown as Stripe.Subscription;
    const event = { id: 'evt_1', type: 'customer.subscription.updated' };

    beforeEach(() => {
      prisma.subscription.findUnique.mockResolvedValue(row);
      prisma.planPrice.findUnique.mockResolvedValue({
        id: 'pp_tl',
        currency: 'SEK',
        interval: 'month',
        plan: plans.tradeloom,
      });
    });

    it("writes the paid plan, state, price and period, and the plan's features, with the event", async () => {
      await service.syncFromStripe(stripeSub(), event);
      expect(tx.stripeEvent.createMany).toHaveBeenCalledWith({
        data: [event],
        skipDuplicates: true,
      });
      expect(tx.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: 't1' },
        data: {
          planKey: 'tradeloom',
          state: 'active',
          endedAt: null,
          stripeSubscriptionId: 'sub_1',
          cancelAtPeriodEnd: false,
          pastDueSince: null,
          planPriceId: 'pp_tl',
          currency: 'SEK',
          interval: 'month',
          currentPeriodEnd: new Date(1_800_000_000_000),
          // A new price: any move to a new price is done
          priceMoveToId: null,
          priceMoveAt: null,
        },
      });
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          features: ['chat', 'catalog', 'store_sync', 'trade_in'],
          chatMessages: 5000,
          chatContactOnly: false,
        },
      });
    });

    it('keeps a coming price move while the shop pays the same price', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        ...row,
        stripeSubscriptionId: 'sub_1',
        state: 'active',
        planPriceId: 'pp_tl',
        priceMoveToId: 'pp_new',
      });
      await service.syncFromStripe(stripeSub(), event);
      const [[{ data }]] = tx.subscription.update.mock.calls as [
        [{ data: object }],
      ];
      expect(data).not.toHaveProperty('priceMoveToId');
    });

    it('takes the features away when the subscription ended', async () => {
      await service.syncFromStripe(stripeSub({ status: 'canceled' }), event);
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ state: 'ended' }) as object,
        }),
      );
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { features: [], chatMessages: 0, chatContactOnly: true },
      });
    });

    it('writes nothing for an event handled at the same time elsewhere', async () => {
      tx.stripeEvent.createMany.mockResolvedValue({ count: 0 });
      await service.syncFromStripe(stripeSub(), event);
      expect(tx.subscription.update).not.toHaveBeenCalled();
    });

    it("never writes another customer's subscription, but records the event", async () => {
      await service.syncFromStripe(stripeSub({ customer: 'cus_x' }), event);
      expect(tx.subscription.update).not.toHaveBeenCalled();
      expect(tx.stripeEvent.createMany).toHaveBeenCalled();
    });

    it("keeps the shop's plan for a price made outside Tradeloom, the state still follows", async () => {
      prisma.planPrice.findUnique.mockResolvedValue(null);
      await service.syncFromStripe(stripeSub({ status: 'past_due' }));
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            planKey: 'chat',
            state: 'past_due',
          }) as object,
        }),
      );
      expect(tx.stripeEvent.createMany).not.toHaveBeenCalled();
    });

    it('tells the admins once when a payment fails, counting grace from the first failure', async () => {
      await service.syncFromStripe(stripeSub({ status: 'past_due' }), event);
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            state: 'past_due',
            pastDueSince: expect.any(Date) as Date,
          }) as object,
        }),
      );
      expect(emails.toAdmins).toHaveBeenCalledWith(
        't1',
        'billing_payment_failed',
        { planName: 'Tradeloom', graceDays: 7 },
      );

      jest.clearAllMocks();
      const since = new Date('2027-01-01T00:00:00Z');
      prisma.subscription.findUnique.mockResolvedValue({
        ...row,
        state: 'past_due',
        stripeSubscriptionId: 'sub_1',
        pastDueSince: since,
      });
      tx.stripeEvent.createMany.mockResolvedValue({ count: 1 });
      await service.syncFromStripe(stripeSub({ status: 'past_due' }), {
        id: 'evt_2',
        type: 'invoice.payment_failed',
      });
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ pastDueSince: since }) as object,
        }),
      );
      expect(emails.toAdmins).not.toHaveBeenCalled();
    });

    it('says why access ended: unpaid after a failed payment, else cancelled', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        ...row,
        state: 'past_due',
        stripeSubscriptionId: 'sub_1',
      });
      await service.syncFromStripe(stripeSub({ status: 'canceled' }), event);
      expect(emails.toAdmins).toHaveBeenCalledWith(
        't1',
        'billing_access_ended',
        { planName: 'Tradeloom', reason: 'payment' },
      );

      emails.toAdmins.mockClear();
      prisma.subscription.findUnique.mockResolvedValue({
        ...row,
        state: 'active',
        stripeSubscriptionId: 'sub_1',
      });
      await service.syncFromStripe(stripeSub({ status: 'canceled' }), event);
      expect(emails.toAdmins).toHaveBeenCalledWith(
        't1',
        'billing_access_ended',
        { planName: 'Tradeloom', reason: 'cancelled' },
      );
    });

    it('notes when it ended, and keeps that through later events', async () => {
      await service.syncFromStripe(stripeSub({ status: 'canceled' }), event);
      const [[first]] = tx.subscription.update.mock.calls as [
        [{ data: { endedAt: Date } }],
      ];
      expect(first.data.endedAt).toBeInstanceOf(Date);

      tx.subscription.update.mockClear();
      const endedAt = new Date('2026-06-01T00:00:00Z');
      prisma.subscription.findUnique.mockResolvedValue({
        ...row,
        state: 'ended',
        endedAt,
        stripeSubscriptionId: 'sub_1',
      });
      await service.syncFromStripe(stripeSub({ status: 'canceled' }), event);
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ endedAt }) as object,
        }),
      );
    });

    it('names the day the data goes when the operator set a period for ended shops', async () => {
      prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue({
        endedShopMonths: 6,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      });
      prisma.subscription.findUnique.mockResolvedValue({
        ...row,
        state: 'active',
        stripeSubscriptionId: 'sub_1',
      });
      await service.syncFromStripe(stripeSub({ status: 'canceled' }), event);
      const [[, , data]] = emails.toAdmins.mock.calls as [
        [string, string, { deletesAt: string }],
      ];
      // Six months from now (the test clock is the real one here)
      const months =
        (Date.parse(data.deletesAt) - Date.now()) / (30.4 * 86_400_000);
      expect(Math.round(months)).toBe(6);
    });

    it('sends nothing for a repeated event', async () => {
      tx.stripeEvent.createMany.mockResolvedValue({ count: 0 });
      await service.syncFromStripe(stripeSub({ status: 'past_due' }), event);
      expect(emails.toAdmins).not.toHaveBeenCalled();
    });

    it("takes the trial's end from Stripe for a trial with a card", async () => {
      await service.syncFromStripe(
        stripeSub({ status: 'trialing', trial_end: 1_800_000_000 }),
        event,
      );
      expect(tx.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            state: 'trialing',
            trialEndsAt: new Date(1_800_000_000_000),
          }) as object,
        }),
      );
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          features: ['chat', 'catalog', 'store_sync', 'trade_in'],
          chatMessages: 200,
          chatContactOnly: false,
        },
      });
    });
  });

  describe('endTrial', () => {
    it('ends a trial past its end, takes the features away and tells the admins', async () => {
      tx.subscription.updateMany.mockResolvedValue({ count: 1 });
      tx.subscription.findUniqueOrThrow.mockResolvedValue({
        tenantId: 't1',
        planKey: 'chat',
        state: 'ended',
        dealMessages: null,
        dealFeatures: [],
        plan: plans.chat,
      });
      await expect(service.endTrial('t1', now)).resolves.toBe(true);
      expect(tx.subscription.updateMany).toHaveBeenCalledWith({
        where: {
          tenantId: 't1',
          state: 'trialing',
          stripeSubscriptionId: null,
          trialEndsAt: { lte: now },
        },
        data: { state: 'ended', endedAt: now },
      });
      expect(tx.tenant.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { features: [], chatMessages: 0, chatContactOnly: true },
      });
      expect(emails.toAdmins).toHaveBeenCalledWith(
        't1',
        'billing_access_ended',
        { planName: 'Chat', reason: 'trial' },
      );
    });

    it('does nothing when the shop paid meanwhile', async () => {
      tx.subscription.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.endTrial('t1', now)).resolves.toBe(false);
      expect(tx.tenant.update).not.toHaveBeenCalled();
      expect(emails.toAdmins).not.toHaveBeenCalled();
    });
  });

  describe('remindTrialEnding', () => {
    it('sends the reminder once, claimed before it is queued', async () => {
      prisma.subscription.updateMany.mockResolvedValue({ count: 1 });
      prisma.subscription.findUniqueOrThrow.mockResolvedValue({
        tenantId: 't1',
        trialEndsAt: new Date('2027-01-13T12:00:00Z'),
        plan: plans.chat,
      });
      await expect(service.remindTrialEnding('t1', now)).resolves.toBe(true);
      expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
        where: {
          tenantId: 't1',
          state: 'trialing',
          stripeSubscriptionId: null,
          trialReminderSentAt: null,
        },
        data: { trialReminderSentAt: now },
      });
      expect(emails.toAdmins).toHaveBeenCalledWith(
        't1',
        'billing_trial_ending',
        { planName: 'Chat', endsAt: '2027-01-13T12:00:00.000Z' },
      );

      emails.toAdmins.mockClear();
      prisma.subscription.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.remindTrialEnding('t1', now)).resolves.toBe(false);
      expect(emails.toAdmins).not.toHaveBeenCalled();
    });
  });
});
