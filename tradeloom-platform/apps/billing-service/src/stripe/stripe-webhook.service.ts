import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService, getErrorMessage } from '@app/shared';
import type Stripe from 'stripe';
import { MessagePackService } from '../packs/message-pack.service';
import { PaymentService } from '../payments/payment.service';
import { SubscriptionService } from '../subscriptions/subscription.service';
import { StripeAccount } from './stripe-account';
import { subscriptionIdOf } from './stripe-sync';

/**
 * Stripe's webhooks (docs/design/billing.md § 6): the signature is checked with
 * STRIPE_WEBHOOK_SECRET (a wrong one is a 400), an event already handled is skipped, and
 * an event about a subscription re-reads it from Stripe before writing, so events arriving
 * late or out of order cannot undo a newer state. A failure is a 500 and Stripe retries.
 */
@Injectable()
export class StripeWebhookService {
  private readonly logger = new Logger(StripeWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
    private readonly subscriptions: SubscriptionService,
    private readonly packs: MessagePackService,
    private readonly payments: PaymentService,
  ) {}

  async handle(
    payload: string,
    signature: string,
  ): Promise<{ received: true }> {
    const event = this.verify(payload, signature);
    const handled = await this.prisma.stripeEvent.findUnique({
      where: { id: event.id },
      select: { id: true },
    });
    if (handled) {
      this.logger.debug({ event: 'stripe_event_repeated', id: event.id });
      return { received: true };
    }
    // A paid invoice (a plan's or a pack's): the owner's income
    if (PaymentService.isPayment(event)) {
      await this.payments.record(event);
      return { received: true };
    }
    // A refund: taken off the owner's income
    if (PaymentService.isRefund(event)) {
      await this.payments.refund(event);
      return { received: true };
    }
    // A pack of extra messages: a one-time payment, no subscription
    if (MessagePackService.isPack(event)) {
      await this.packs.record(event);
      return { received: true };
    }
    const subscriptionId = subscriptionIdOf(event);
    const record = { id: event.id, type: event.type };
    if (!subscriptionId) {
      await this.subscriptions.recordEvent(record);
      return { received: true };
    }
    const subscription =
      await this.account.api.subscriptions.retrieve(subscriptionId);
    await this.subscriptions.syncFromStripe(subscription, record);
    return { received: true };
  }

  private verify(payload: string, signature: string): Stripe.Event {
    const secret = this.account.webhookSecret;
    // `api` is the 503 while payments are off
    const stripe = this.account.api;
    if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not set');
    try {
      return stripe.webhooks.constructEvent(payload, signature, secret);
    } catch (error) {
      this.logger.warn({
        event: 'stripe_webhook_refused',
        error: getErrorMessage(error),
      });
      throw new BadRequestException('Invalid Stripe signature');
    }
  }
}
