import type { PrismaService } from '@app/shared';
import type { PlanService } from '../plans/plan.service';
import type { StripeAccount } from '../stripe/stripe-account';
import type { StripeCatalogService } from '../stripe/stripe-catalog.service';
import type { SubscriptionService } from '../subscriptions/subscription.service';
import { ShopBillingService } from './shop-billing.service';

const chatPlan = { key: 'chat', name: 'Chat' };
const freeRow = {
  tenantId: 't1',
  planKey: 'chat',
  plan: chatPlan,
  planPrice: null,
  state: 'free',
  currency: null,
  interval: null,
  stripeCustomerId: null,
  stripeSubscriptionId: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  trialEndsAt: null as Date | null,
};
const payingRow = {
  ...freeRow,
  state: 'active',
  currency: 'EUR',
  interval: 'month',
  planPrice: { currency: 'EUR', interval: 'month', amount: 4500 },
  stripeCustomerId: 'cus_1',
  stripeSubscriptionId: 'sub_1',
  currentPeriodEnd: new Date('2027-01-27T00:00:00Z'),
};

describe('ShopBillingService', () => {
  const stripe = {
    customers: { create: jest.fn() },
    checkout: { sessions: { create: jest.fn() } },
    billingPortal: { sessions: { create: jest.fn() } },
    subscriptions: { retrieve: jest.fn(), update: jest.fn() },
  };
  const account = {
    mode: 'test',
    api: stripe,
    appLink: (path: string) => `https://app.test${path}`,
  };
  const prisma = {
    businessProfile: { findUnique: jest.fn() },
    tenant: { findUniqueOrThrow: jest.fn() },
    user: { findFirst: jest.fn() },
    plan: { count: jest.fn() },
  };
  const catalog = {
    currentPrice: jest.fn(),
    portalConfiguration: jest.fn(),
  };
  const plans = { listOffered: jest.fn() };
  const subscriptions = {
    find: jest.fn(),
    linkCustomer: jest.fn(),
    syncFromStripe: jest.fn(),
  };
  const service = new ShopBillingService(
    prisma as unknown as PrismaService,
    account as unknown as StripeAccount,
    catalog as unknown as StripeCatalogService,
    plans as unknown as PlanService,
    subscriptions as unknown as SubscriptionService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    account.mode = 'test';
    subscriptions.find.mockResolvedValue(freeRow);
    prisma.businessProfile.findUnique.mockResolvedValue({ currency: 'SEK' });
    prisma.tenant.findUniqueOrThrow.mockResolvedValue({ name: 'Shop' });
    prisma.user.findFirst.mockResolvedValue({ email: 'admin@example.test' });
    prisma.plan.count.mockResolvedValue(1);
    plans.listOffered.mockResolvedValue([]);
    catalog.currentPrice.mockResolvedValue({ stripePriceId: 'price_1' });
    stripe.customers.create.mockResolvedValue({ id: 'cus_new' });
    subscriptions.linkCustomer.mockResolvedValue('cus_new');
    stripe.checkout.sessions.create.mockResolvedValue({
      url: 'https://checkout.stripe.test/s',
    });
  });

  describe('get', () => {
    it('lets a free shop choose a plan in its profile currency', async () => {
      const billing = await service.get('t1');
      expect(billing).toMatchObject({
        payments: 'test',
        plan: chatPlan,
        state: 'free',
        price: null,
        currency: 'SEK',
        canCheckout: true,
        canChangePlan: false,
        canManage: false,
      });
    });

    it('offers EUR to a shop not working in kronor', async () => {
      prisma.businessProfile.findUnique.mockResolvedValue({ currency: 'NOK' });
      expect((await service.get('t1')).currency).toBe('EUR');
    });

    it("shows a paying shop's price, period and the actions it has", async () => {
      subscriptions.find.mockResolvedValue(payingRow);
      expect(await service.get('t1')).toMatchObject({
        price: { currency: 'EUR', interval: 'month', amount: 4500 },
        currentPeriodEnd: '2027-01-27T00:00:00.000Z',
        currency: 'EUR',
        canCheckout: false,
        canChangePlan: true,
        canManage: true,
      });
    });

    it('offers no action while payments are off', async () => {
      account.mode = 'off';
      subscriptions.find.mockResolvedValue(payingRow);
      expect(await service.get('t1')).toMatchObject({
        payments: 'off',
        canCheckout: false,
        canChangePlan: false,
        canManage: false,
      });
    });
  });

  describe('startCheckout', () => {
    const dto = { plan: 'chat', interval: 'month' as const };

    it("opens Checkout on the plan's current price for the shop's new Stripe customer", async () => {
      const redirect = await service.startCheckout('t1', 'u1', dto);
      expect(catalog.currentPrice).toHaveBeenCalledWith('chat', 'SEK', 'month');
      expect(stripe.customers.create).toHaveBeenCalledWith(
        {
          name: 'Shop',
          email: 'admin@example.test',
          metadata: { tenantId: 't1' },
        },
        { idempotencyKey: 'customer-t1-u1' },
      );
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'u1', tenantId: 't1' },
        select: { email: true },
      });
      expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'subscription',
          customer: 'cus_new',
          client_reference_id: 't1',
          line_items: [{ price: 'price_1', quantity: 1 }],
          subscription_data: { metadata: { tenantId: 't1' } },
          success_url: 'https://app.test/settings?tab=billing&checkout=done',
        }),
      );
      expect(redirect).toEqual({ url: 'https://checkout.stripe.test/s' });
    });

    it('refuses a shop already paying (409) and a plan not offered (400)', async () => {
      subscriptions.find.mockResolvedValue(payingRow);
      await expect(
        service.startCheckout('t1', 'u1', dto),
      ).rejects.toMatchObject({ status: 409 });
      subscriptions.find.mockResolvedValue(freeRow);
      prisma.plan.count.mockResolvedValue(0);
      await expect(
        service.startCheckout('t1', 'u1', dto),
      ).rejects.toMatchObject({ status: 400 });
      expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    });

    it("keeps a trial's remaining days: Stripe charges at the trial's end", async () => {
      const trialEndsAt = new Date('2027-01-20T12:00:00Z');
      subscriptions.find.mockResolvedValue({
        ...freeRow,
        state: 'trialing',
        trialEndsAt,
      });
      await service.startCheckout(
        't1',
        'u1',
        dto,
        new Date('2027-01-10T12:00:00Z'),
      );
      expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          subscription_data: {
            metadata: { tenantId: 't1' },
            trial_end: trialEndsAt.getTime() / 1000,
          },
        }),
      );
    });

    it('charges at once when the trial ends within 48 hours (Stripe’s minimum)', async () => {
      subscriptions.find.mockResolvedValue({
        ...freeRow,
        state: 'trialing',
        trialEndsAt: new Date('2027-01-11T12:00:00Z'),
      });
      await service.startCheckout(
        't1',
        'u1',
        dto,
        new Date('2027-01-10T12:00:00Z'),
      );
      expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          subscription_data: { metadata: { tenantId: 't1' } },
        }),
      );
    });

    it('refuses a pending shop', async () => {
      subscriptions.find.mockResolvedValue({ ...freeRow, state: 'pending' });
      await expect(
        service.startCheckout('t1', 'u1', dto),
      ).rejects.toMatchObject({ status: 409 });
    });
  });

  describe('changePlan', () => {
    beforeEach(() => {
      subscriptions.find.mockResolvedValue(payingRow);
      stripe.subscriptions.retrieve.mockResolvedValue({
        id: 'sub_1',
        items: {
          data: [{ id: 'si_1', price: { id: 'old' }, current_period_end: 1 }],
        },
      });
      stripe.subscriptions.update.mockResolvedValue({ id: 'sub_1' });
    });

    it("moves the Stripe subscription's item to the new price, prorated, and writes what Stripe answers", async () => {
      await service.changePlan('t1', 'u1', {
        plan: 'tradeloom',
        interval: 'year',
      });
      expect(catalog.currentPrice).toHaveBeenCalledWith(
        'tradeloom',
        'EUR',
        'year',
      );
      expect(stripe.subscriptions.update).toHaveBeenCalledWith('sub_1', {
        items: [{ id: 'si_1', price: 'price_1' }],
        proration_behavior: 'create_prorations',
        metadata: { tenantId: 't1' },
      });
      expect(subscriptions.syncFromStripe).toHaveBeenCalledWith({
        id: 'sub_1',
      });
    });

    it('refuses the plan it has (400) and a shop not paying (409)', async () => {
      await expect(
        service.changePlan('t1', 'u1', { plan: 'chat', interval: 'month' }),
      ).rejects.toMatchObject({ status: 400 });
      subscriptions.find.mockResolvedValue(freeRow);
      await expect(
        service.changePlan('t1', 'u1', {
          plan: 'tradeloom',
          interval: 'month',
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(stripe.subscriptions.update).not.toHaveBeenCalled();
    });
  });

  it("opens the portal for the shop's customer only", async () => {
    await expect(service.openPortal('t1')).rejects.toMatchObject({
      status: 409,
    });
    subscriptions.find.mockResolvedValue(payingRow);
    catalog.portalConfiguration.mockResolvedValue('bpc_1');
    stripe.billingPortal.sessions.create.mockResolvedValue({
      url: 'https://billing.stripe.test/p',
    });
    expect(await service.openPortal('t1')).toEqual({
      url: 'https://billing.stripe.test/p',
    });
    expect(stripe.billingPortal.sessions.create).toHaveBeenCalledWith({
      customer: 'cus_1',
      configuration: 'bpc_1',
      return_url: 'https://app.test/settings?tab=billing',
    });
  });
});
