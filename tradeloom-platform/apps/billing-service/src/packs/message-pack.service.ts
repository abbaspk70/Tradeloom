import { Injectable, Logger } from '@nestjs/common';
import { PrismaService, shopMonth } from '@app/shared';
import type Stripe from 'stripe';
import { BillingEmailsService } from '../subscriptions/billing-emails.service';
import {
  claimEvent,
  type HandledEvent,
} from '../subscriptions/subscription.service';

/** Checkout sessions for a pack carry this in their metadata */
export const PACK_KIND = 'message_pack';

/** "2026-12" on the shop's clock, the month chat-service counts messages and packs in (its usageMonth) */
export const chatMonth = (at: Date) => shopMonth(at);

/**
 * Extra chat messages (docs/design/billing.md § 6): a paid one-time Checkout becomes a
 * MessagePack for the month it was paid, recorded with its webhook event in one
 * transaction (one pack per session). chat-service adds the month's packs to the
 * allowance, so the chat answers again at once. Only for the shop's own Stripe customer.
 */
@Injectable()
export class MessagePackService {
  private readonly logger = new Logger(MessagePackService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: BillingEmailsService,
  ) {}

  /** Whether a webhook event is a pack's Checkout (the rest are subscriptions') */
  static isPack(event: Stripe.Event): boolean {
    if (event.type !== 'checkout.session.completed') return false;
    const session = event.data.object;
    return session.mode === 'payment' && session.metadata?.kind === PACK_KIND;
  }

  async record(event: Stripe.Event): Promise<void> {
    const session = event.data.object as Stripe.Checkout.Session;
    const handled: HandledEvent = { id: event.id, type: event.type };
    const tenantId = session.metadata?.tenantId ?? null;
    const messages = Number(session.metadata?.messages);
    const customerId =
      typeof session.customer === 'string'
        ? session.customer
        : (session.customer?.id ?? null);
    const subscription = tenantId
      ? await this.prisma.subscription.findUnique({
          where: { tenantId },
          select: { stripeCustomerId: true },
        })
      : null;
    const context = { tenantId, stripeCheckoutSessionId: session.id };
    const refused =
      !subscription || subscription.stripeCustomerId !== customerId
        ? 'customer_mismatch'
        : session.payment_status !== 'paid'
          ? 'not_paid'
          : !Number.isInteger(messages) || messages <= 0
            ? 'no_messages'
            : null;
    if (refused || !tenantId) {
      this.logger.error({ event: `message_pack_${refused}`, ...context });
      await this.prisma.$transaction((tx) => claimEvent(tx, handled));
      return;
    }
    const month = chatMonth(new Date(event.created * 1000));
    const created = await this.prisma.$transaction(async (tx) => {
      if (!(await claimEvent(tx, handled))) return false;
      const { count } = await tx.messagePack.createMany({
        data: [
          {
            tenantId,
            month,
            messages,
            amount: session.amount_subtotal ?? session.amount_total ?? 0,
            currency: (session.currency ?? '').toUpperCase(),
            stripeCheckoutSessionId: session.id,
          },
        ],
        skipDuplicates: true,
      });
      return count === 1;
    });
    if (!created) return;
    this.logger.log({
      event: 'message_pack_bought',
      ...context,
      month,
      messages,
    });
    await this.emails.toAdmins(tenantId, 'billing_pack_bought', {
      messages,
      month,
    });
  }

  /** Extra messages bought for this month */
  async thisMonth(tenantId: string, now = new Date()): Promise<number> {
    const { _sum } = await this.prisma.messagePack.aggregate({
      where: { tenantId, month: chatMonth(now) },
      _sum: { messages: true },
    });
    return _sum.messages ?? 0;
  }
}
