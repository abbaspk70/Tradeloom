import type { PrismaService } from '@app/shared';
import type { PriceMoveService } from '../price-moves/price-move.service';
import type { StripeAccount } from '../stripe/stripe-account';
import { BillingClockWorker } from './billing-clock.worker';
import type { SubscriptionService } from './subscription.service';

describe('BillingClockWorker', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  const prisma = {
    subscription: { findMany: jest.fn() },
    billingSettings: { findUniqueOrThrow: jest.fn() },
  };
  const stripe = { subscriptions: { retrieve: jest.fn(), cancel: jest.fn() } };
  const account = { mode: 'test' as 'off' | 'test', api: stripe };
  const subscriptions = {
    remindTrialEnding: jest.fn(),
    endTrial: jest.fn(),
    syncFromStripe: jest.fn(),
  };
  const priceMoves = { due: jest.fn(), move: jest.fn() };
  const clock = new BillingClockWorker(
    prisma as unknown as PrismaService,
    account as unknown as StripeAccount,
    subscriptions as unknown as SubscriptionService,
    priceMoves as unknown as PriceMoveService,
  );
  type Where = { where: Record<string, unknown> };
  // The three queries, told apart by what they ask
  const rows = (reminders: object[], ended: object[], grace: object[]) =>
    prisma.subscription.findMany.mockImplementation(({ where }: Where) =>
      Promise.resolve(
        where.state === 'past_due'
          ? grace
          : 'trialReminderSentAt' in where
            ? reminders
            : ended,
      ),
    );

  afterAll(() => clock.onModuleDestroy());

  beforeEach(() => {
    jest.clearAllMocks();
    account.mode = 'test';
    prisma.billingSettings.findUniqueOrThrow.mockResolvedValue({
      graceDays: 7,
    });
    subscriptions.remindTrialEnding.mockResolvedValue(true);
    subscriptions.endTrial.mockResolvedValue(true);
    rows([], [], []);
    priceMoves.due.mockResolvedValue([]);
  });

  it('asks for trials ending within 3 days, trials past their end and grace past 7 days', async () => {
    await clock.tick(now);
    const wheres = prisma.subscription.findMany.mock.calls.map(
      ([arg]: [Where]) => arg.where,
    );
    expect(wheres).toEqual([
      {
        state: 'trialing',
        stripeSubscriptionId: null,
        trialReminderSentAt: null,
        trialEndsAt: { gt: now, lte: new Date('2027-01-13T12:00:00Z') },
      },
      {
        state: 'trialing',
        stripeSubscriptionId: null,
        trialEndsAt: { lte: now },
      },
      {
        state: 'past_due',
        stripeSubscriptionId: { not: null },
        pastDueSince: { lte: new Date('2027-01-03T12:00:00Z') },
      },
    ]);
  });

  it('reminds, ends trials and cancels unpaid subscriptions in Stripe', async () => {
    rows(
      [{ tenantId: 't1' }],
      [{ tenantId: 't2' }],
      [{ tenantId: 't3', stripeSubscriptionId: 'sub_3' }],
    );
    stripe.subscriptions.retrieve.mockResolvedValue({
      id: 'sub_3',
      status: 'past_due',
    });
    const cancelled = { id: 'sub_3', status: 'canceled' };
    stripe.subscriptions.cancel.mockResolvedValue(cancelled);
    await expect(clock.tick(now)).resolves.toEqual({
      reminded: 1,
      trialsEnded: 1,
      graceEnded: 1,
      pricesMoved: 0,
      failed: 0,
    });
    expect(subscriptions.remindTrialEnding).toHaveBeenCalledWith('t1', now);
    expect(subscriptions.endTrial).toHaveBeenCalledWith('t2', now);
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_3', {
      invoice_now: false,
      prorate: false,
    });
    expect(subscriptions.syncFromStripe).toHaveBeenCalledWith(cancelled);
  });

  it('applies a subscription Stripe already cancelled without cancelling it again', async () => {
    rows([], [], [{ tenantId: 't3', stripeSubscriptionId: 'sub_3' }]);
    const cancelled = { id: 'sub_3', status: 'canceled' };
    stripe.subscriptions.retrieve.mockResolvedValue(cancelled);
    await clock.tick(now);
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(subscriptions.syncFromStripe).toHaveBeenCalledWith(cancelled);
  });

  it('counts a failing shop and goes on with the others', async () => {
    rows([], [{ tenantId: 't1' }, { tenantId: 't2' }], []);
    subscriptions.endTrial
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValueOnce(true);
    await expect(clock.tick(now)).resolves.toMatchObject({
      trialsEnded: 1,
      failed: 1,
    });
    expect(subscriptions.endTrial).toHaveBeenCalledTimes(2);
  });

  it('moves the shops whose price notice is over', async () => {
    priceMoves.due.mockResolvedValue(['t4', 't5']);
    priceMoves.move.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(clock.tick(now)).resolves.toMatchObject({
      pricesMoved: 1,
      failed: 0,
    });
    expect(priceMoves.due).toHaveBeenCalledWith(now);
    expect(priceMoves.move).toHaveBeenCalledWith('t4');
    expect(priceMoves.move).toHaveBeenCalledWith('t5');
  });

  it('does nothing while payments are off', async () => {
    account.mode = 'off';
    rows([{ tenantId: 't1' }], [{ tenantId: 't2' }], []);
    await clock.tick(now);
    expect(prisma.subscription.findMany).not.toHaveBeenCalled();
    expect(subscriptions.endTrial).not.toHaveBeenCalled();
    expect(priceMoves.due).not.toHaveBeenCalled();
  });
});
