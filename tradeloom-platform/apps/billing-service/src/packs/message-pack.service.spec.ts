import type { PrismaService } from '@app/shared';
import type Stripe from 'stripe';
import type { BillingEmailsService } from '../subscriptions/billing-emails.service';
import { MessagePackService } from './message-pack.service';

describe('MessagePackService', () => {
  const tx = {
    stripeEvent: { createMany: jest.fn() },
    messagePack: { createMany: jest.fn() },
  };
  const prisma = {
    subscription: { findUnique: jest.fn() },
    messagePack: { aggregate: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const emails = { toAdmins: jest.fn() };
  const service = new MessagePackService(
    prisma as unknown as PrismaService,
    emails as unknown as BillingEmailsService,
  );
  // 2027-01-31T23:30:00Z: 00:30 on 1 February in Sweden, so February's pack
  const event = (session: object = {}) =>
    ({
      id: 'evt_1',
      type: 'checkout.session.completed',
      created: 1801438200,
      data: {
        object: {
          id: 'cs_1',
          mode: 'payment',
          customer: 'cus_1',
          payment_status: 'paid',
          amount_subtotal: 14900,
          amount_total: 18625,
          currency: 'sek',
          metadata: { tenantId: 't1', kind: 'message_pack', messages: '1000' },
          ...session,
        },
      },
    }) as unknown as Stripe.Event;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.subscription.findUnique.mockResolvedValue({
      stripeCustomerId: 'cus_1',
    });
    tx.stripeEvent.createMany.mockResolvedValue({ count: 1 });
    tx.messagePack.createMany.mockResolvedValue({ count: 1 });
  });

  it('tells a pack’s Checkout from a subscription’s', () => {
    expect(MessagePackService.isPack(event())).toBe(true);
    expect(MessagePackService.isPack(event({ mode: 'subscription' }))).toBe(
      false,
    );
    expect(MessagePackService.isPack(event({ metadata: {} }))).toBe(false);
  });

  it('writes the pack for the month it was paid, with the event, and tells the admins', async () => {
    await service.record(event());
    expect(tx.stripeEvent.createMany).toHaveBeenCalledWith({
      data: [{ id: 'evt_1', type: 'checkout.session.completed' }],
      skipDuplicates: true,
    });
    expect(tx.messagePack.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenantId: 't1',
          month: '2027-02',
          messages: 1000,
          amount: 14900,
          currency: 'SEK',
          stripeCheckoutSessionId: 'cs_1',
        },
      ],
      skipDuplicates: true,
    });
    expect(emails.toAdmins).toHaveBeenCalledWith('t1', 'billing_pack_bought', {
      messages: 1000,
      month: '2027-02',
    });
  });

  it('writes nothing twice for a repeated event', async () => {
    tx.stripeEvent.createMany.mockResolvedValue({ count: 0 });
    await service.record(event());
    expect(tx.messagePack.createMany).not.toHaveBeenCalled();
    expect(emails.toAdmins).not.toHaveBeenCalled();
  });

  it('never gives a pack paid by another customer, or one not paid, but records the event', async () => {
    await service.record(event({ customer: 'cus_x' }));
    await service.record(event({ payment_status: 'unpaid' }));
    prisma.subscription.findUnique.mockResolvedValue(null);
    await service.record(event());
    expect(tx.messagePack.createMany).not.toHaveBeenCalled();
    expect(tx.stripeEvent.createMany).toHaveBeenCalledTimes(3);
    expect(emails.toAdmins).not.toHaveBeenCalled();
  });

  it("sums this month's packs", async () => {
    prisma.messagePack.aggregate.mockResolvedValue({
      _sum: { messages: 2000 },
    });
    await expect(
      service.thisMonth('t1', new Date('2027-01-10T00:00:00Z')),
    ).resolves.toBe(2000);
    expect(prisma.messagePack.aggregate).toHaveBeenCalledWith({
      where: { tenantId: 't1', month: '2027-01' },
      _sum: { messages: true },
    });
  });
});
