import type Stripe from 'stripe';
import type { PrismaService } from '@app/shared';
import type { StripeAccount } from '../stripe/stripe-account';
import { PaymentService, paidInvoiceOf, refundOf } from './payment.service';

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
    payment: { createMany: jest.fn(), updateMany: jest.fn() },
  };
  const prisma = {
    subscription: { findUnique: jest.fn() },
    payment: { findUnique: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const stripe = { invoicePayments: { list: jest.fn() } };
  const service = new PaymentService(
    prisma as unknown as PrismaService,
    { api: stripe } as unknown as StripeAccount,
  );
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

  describe('refund', () => {
    const refunded = (
      amount_refunded: number,
      payment_intent: string | null = 'pi_1',
    ) =>
      ({
        id: 'evt_r',
        type: 'charge.refunded',
        created: 2,
        data: { object: { id: 'ch_1', payment_intent, amount_refunded } },
      }) as unknown as Stripe.ChargeRefundedEvent;

    beforeEach(() => {
      stripe.invoicePayments.list.mockResolvedValue({
        data: [{ invoice: 'in_1' }],
      });
      prisma.payment.findUnique.mockResolvedValue({
        id: 'in_1',
        amountPaid: 61875,
        tax: 12375,
      });
      tx.payment.updateMany.mockResolvedValue({ count: 1 });
    });

    it("writes the charge's refunded total and its VAT share on the invoice's payment, only upwards", async () => {
      await service.refund(refunded(30000));
      expect(stripe.invoicePayments.list).toHaveBeenCalledWith({
        payment: { type: 'payment_intent', payment_intent: 'pi_1' },
        limit: 1,
      });
      expect(tx.stripeEvent.createMany).toHaveBeenCalledWith({
        data: [{ id: 'evt_r', type: 'charge.refunded' }],
        skipDuplicates: true,
      });
      expect(tx.payment.updateMany).toHaveBeenCalledWith({
        where: { id: 'in_1', refunded: { lt: 30000 } },
        data: { refunded: 30000, refundedTax: 6000 },
      });
    });

    it('records the event and writes nothing for a charge without a known invoice', async () => {
      await service.refund(refunded(100, null));
      stripe.invoicePayments.list.mockResolvedValue({ data: [] });
      await service.refund(refunded(100));
      expect(tx.stripeEvent.createMany).toHaveBeenCalledTimes(2);
      expect(tx.payment.updateMany).not.toHaveBeenCalled();
    });
  });
});

describe('refundOf', () => {
  it('never takes off more than was paid, VAT in proportion', () => {
    expect(refundOf({ amountPaid: 61875, tax: 12375 }, 61875)).toEqual({
      refunded: 61875,
      refundedTax: 12375,
    });
    expect(refundOf({ amountPaid: 61875, tax: 12375 }, 99999)).toEqual({
      refunded: 61875,
      refundedTax: 12375,
    });
    expect(refundOf({ amountPaid: 18625, tax: 3725 }, 10000)).toEqual({
      refunded: 10000,
      refundedTax: 2000,
    });
  });
});
