import { Injectable, Logger } from '@nestjs/common';
import { BillingCurrencyValues, PrismaService } from '@app/shared';
import type { BillingCurrency, PaymentKind } from '@app/shared';
import type Stripe from 'stripe';
import { idOf } from '../stripe/stripe-sync';
import {
  claimEvent,
  type HandledEvent,
} from '../subscriptions/subscription.service';

/** A paid invoice as the owner's income records it */
export interface PaidInvoice {
  id: string;
  kind: PaymentKind;
  currency: BillingCurrency;
  amountPaid: number;
  tax: number;
  paidAt: Date;
  customerId: string | null;
}

/**
 * A paid invoice from its webhook: what it was for (a subscription's is the plan, any
 * other a pack), its currency, the amount with VAT and the VAT in it, and when it was paid.
 * Null for nothing paid (a trial's first invoice) or a currency Tradeloom does not sell in.
 */
export function paidInvoiceOf(
  invoice: Stripe.Invoice,
  eventCreated: number,
): PaidInvoice | null {
  const currency = invoice.currency.toUpperCase();
  if (invoice.amount_paid <= 0 || !isBillingCurrency(currency)) return null;
  const paidAt = invoice.status_transitions.paid_at ?? eventCreated;
  return {
    id: invoice.id,
    kind: invoice.parent?.type === 'subscription_details' ? 'plan' : 'pack',
    currency,
    amountPaid: invoice.amount_paid,
    tax: (invoice.total_taxes ?? []).reduce((sum, tax) => sum + tax.amount, 0),
    paidAt: new Date(paidAt * 1000),
    customerId: idOf(invoice.customer),
  };
}

const isBillingCurrency = (value: string): value is BillingCurrency =>
  (BillingCurrencyValues as readonly string[]).includes(value);

/**
 * The owner's income (docs/design/billing.md § 1, B6c): each paid Stripe invoice becomes a
 * Payment with its webhook event in one transaction, so an invoice is counted once. The
 * shop is the one whose Stripe customer paid; a payment from a customer Tradeloom does not
 * know is still income, kept without a shop and logged.
 */
@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(private readonly prisma: PrismaService) {}

  static isPayment(event: Stripe.Event): event is Stripe.InvoicePaidEvent {
    return event.type === 'invoice.paid';
  }

  async record(event: Stripe.InvoicePaidEvent): Promise<void> {
    const handled: HandledEvent = { id: event.id, type: event.type };
    const paid = paidInvoiceOf(event.data.object, event.created);
    const shop = paid?.customerId
      ? await this.prisma.subscription.findUnique({
          where: { stripeCustomerId: paid.customerId },
          select: { tenantId: true },
        })
      : null;
    const recorded = await this.prisma.$transaction(async (tx) => {
      if (!(await claimEvent(tx, handled)) || !paid) return false;
      const { count } = await tx.payment.createMany({
        data: [
          {
            id: paid.id,
            tenantId: shop?.tenantId ?? null,
            kind: paid.kind,
            currency: paid.currency,
            amountPaid: paid.amountPaid,
            tax: paid.tax,
            paidAt: paid.paidAt,
          },
        ],
        skipDuplicates: true,
      });
      return count === 1;
    });
    if (!paid) {
      this.logger.debug({
        event: 'payment_skipped',
        invoiceId: event.data.object.id,
      });
      return;
    }
    if (recorded && !shop) {
      this.logger.error({
        event: 'payment_customer_unknown',
        invoiceId: paid.id,
      });
    }
    if (recorded) {
      this.logger.log({
        event: 'payment_recorded',
        tenantId: shop?.tenantId ?? null,
        kind: paid.kind,
        currency: paid.currency,
        amountPaid: paid.amountPaid,
      });
    }
  }
}
