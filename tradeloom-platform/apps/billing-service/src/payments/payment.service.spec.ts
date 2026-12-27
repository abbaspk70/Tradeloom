import type Stripe from 'stripe';
import type { PrismaService } from '@app/shared';
import { PaymentService, paidInvoiceOf } from './payment.service';

const invoice = (over: Record<string, unknown> = {}) =>
  ({
    id: 'in_1',
    object: 'invoice',
    currency: 'sek',
    amount_paid: 61875,
    total_taxes: [{ amount: 12375, tax_behavior: 'exclusive' }],
    status_transitions: { paid_at: 1798300000 },
    parent: { type: 'subscription_details', subscription_details: {} },
    customer: 'cus_1',
    ...over,
  }) as unknown as Stripe.Invoice;

describe('paidInvoiceOf', () => {
  it('reads a subscription invoice: the plan, the amount with VAT, the VAT, when paid', () => {
    expect(paidInvoiceOf(invoice(), 1)).toEqual({
      id: 'in_1',
      kind: 'plan',
      currency: 'SEK',
      amountPaid: 61875,
      tax: 12375,
      paidAt: new Date(1798300000 * 1000),
      customerId: 'cus_1',
    });
  });

  it('calls any other invoice a pack, and falls back to the event time without paid_at', () => {
    const paid = paidInvoiceOf(
      invoice({
        parent: null,
        total_taxes: null,
        status_transitions: { paid_at: null },
        customer: { id: 'cus_2' },
      }),
      1798000000,
    );
    expect(paid).toMatchObject({
      kind: 'pack',
      tax: 0,
      paidAt: new Date(1798000000 * 1000),
      customerId: 'cus_2',
    });
  });

  it('skips nothing paid and a currency Tradeloom does not sell in', () => {
    expect(paidInvoiceOf(invoice({ amount_paid: 0 }), 1)).toBeNull();
    expect(paidInvoiceOf(invoice({ currency: 'usd' }), 1)).toBeNull();
  });
});

describe('PaymentService', () => {
  const tx = {
    stripeEvent: { createMany: jest.fn() },
    payment: { createMany: jest.fn() },
  };
  const prisma = {
    subscription: { findUnique: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const service = new PaymentService(prisma as unknown as PrismaService);
  const event = (object: Stripe.Invoice) =>
    ({
      id: 'evt_1',
      type: 'invoice.paid',
      created: 1,
      data: { object },
    }) as unknown as Stripe.InvoicePaidEvent;

  beforeEach(() => {
    jest.clearAllMocks();
    tx.stripeEvent.createMany.mockResolvedValue({ count: 1 });
    tx.payment.createMany.mockResolvedValue({ count: 1 });
    prisma.subscription.findUnique.mockResolvedValue({ tenantId: 't1' });
  });

  it('records the payment for the shop whose Stripe customer paid, with its event', async () => {
    await service.record(event(invoice()));
    expect(prisma.subscription.findUnique).toHaveBeenCalledWith({
      where: { stripeCustomerId: 'cus_1' },
      select: { tenantId: true },
    });
    expect(tx.stripeEvent.createMany).toHaveBeenCalledWith({
      data: [{ id: 'evt_1', type: 'invoice.paid' }],
      skipDuplicates: true,
    });
    expect(tx.payment.createMany).toHaveBeenCalledWith({
      data: [
        {
          id: 'in_1',
          tenantId: 't1',
          kind: 'plan',
          currency: 'SEK',
          amountPaid: 61875,
          tax: 12375,
          paidAt: new Date(1798300000 * 1000),
        },
      ],
      skipDuplicates: true,
    });
  });

  it('keeps income from an unknown customer without a shop', async () => {
    prisma.subscription.findUnique.mockResolvedValue(null);
    await service.record(event(invoice()));
    expect(tx.payment.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ tenantId: null })],
      }),
    );
  });

  it('writes nothing for an event already claimed, and only the event for nothing paid', async () => {
    tx.stripeEvent.createMany.mockResolvedValue({ count: 0 });
    await service.record(event(invoice()));
    expect(tx.payment.createMany).not.toHaveBeenCalled();
    tx.stripeEvent.createMany.mockResolvedValue({ count: 1 });
    await service.record(event(invoice({ amount_paid: 0 })));
    expect(tx.stripeEvent.createMany).toHaveBeenCalledTimes(2);
    expect(tx.payment.createMany).not.toHaveBeenCalled();
  });
});
