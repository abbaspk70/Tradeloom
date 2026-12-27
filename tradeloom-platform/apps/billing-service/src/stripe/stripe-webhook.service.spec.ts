import Stripe from 'stripe';
import type { PrismaService } from '@app/shared';
import type { MessagePackService } from '../packs/message-pack.service';
import type { PaymentService } from '../payments/payment.service';
import type { SubscriptionService } from '../subscriptions/subscription.service';
import type { StripeAccount } from './stripe-account';
import { StripeWebhookService } from './stripe-webhook.service';

const SECRET = 'whsec_test_only';

describe('StripeWebhookService', () => {
  // The real SDK checks signatures (no network); only the API calls are stubbed
  const real = new Stripe('sk_test_not_real');
  const retrieve = jest.fn();
  const account = {
    webhookSecret: SECRET,
    api: { webhooks: real.webhooks, subscriptions: { retrieve } },
  };
  const prisma = { stripeEvent: { findUnique: jest.fn() } };
  const subscriptions = { syncFromStripe: jest.fn(), recordEvent: jest.fn() };
  const packs = { record: jest.fn() };
  const payments = { record: jest.fn(), refund: jest.fn() };
  const service = new StripeWebhookService(
    prisma as unknown as PrismaService,
    account as unknown as StripeAccount,
    subscriptions as unknown as SubscriptionService,
    packs as unknown as MessagePackService,
    payments as unknown as PaymentService,
  );
  const signed = (event: object) => {
    const payload = JSON.stringify(event);
    const signature = real.webhooks.generateTestHeaderString({
      payload,
      secret: SECRET,
    });
    return [payload, signature] as const;
  };
  const subscriptionEvent = {
    id: 'evt_1',
    object: 'event',
    type: 'customer.subscription.updated',
    data: { object: { id: 'sub_1', object: 'subscription' } },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.stripeEvent.findUnique.mockResolvedValue(null);
    retrieve.mockResolvedValue({ id: 'sub_1', status: 'active' });
  });

  it('re-reads the subscription from Stripe and syncs it with the event', async () => {
    await service.handle(...signed(subscriptionEvent));
    expect(retrieve).toHaveBeenCalledWith('sub_1');
    expect(subscriptions.syncFromStripe).toHaveBeenCalledWith(
      { id: 'sub_1', status: 'active' },
      { id: 'evt_1', type: 'customer.subscription.updated' },
    );
  });

  it('refuses a wrong signature (400) and changes nothing', async () => {
    const [payload] = signed(subscriptionEvent);
    const forged = real.webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_someone_else',
    });
    await expect(service.handle(payload, forged)).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      service.handle(
        payload.replace('sub_1', 'sub_2'),
        signed(subscriptionEvent)[1],
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(subscriptions.syncFromStripe).not.toHaveBeenCalled();
  });

  it('records a paid invoice as income, without touching the subscription', async () => {
    const invoiceEvent = {
      id: 'evt_inv',
      object: 'event',
      type: 'invoice.paid',
      data: { object: { id: 'in_1', object: 'invoice' } },
    };
    await service.handle(...signed(invoiceEvent));
    expect(payments.record).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'evt_inv', type: 'invoice.paid' }),
    );
    expect(retrieve).not.toHaveBeenCalled();
    expect(subscriptions.recordEvent).not.toHaveBeenCalled();
  });

  it('takes a refund off the income, without touching the subscription', async () => {
    await service.handle(
      ...signed({
        id: 'evt_ref',
        object: 'event',
        type: 'charge.refunded',
        data: { object: { id: 'ch_1', object: 'charge' } },
      }),
    );
    expect(payments.refund).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'evt_ref', type: 'charge.refunded' }),
    );
    expect(retrieve).not.toHaveBeenCalled();
  });

  it('skips an event already handled', async () => {
    prisma.stripeEvent.findUnique.mockResolvedValue({ id: 'evt_1' });
    await service.handle(...signed(subscriptionEvent));
    expect(retrieve).not.toHaveBeenCalled();
    expect(subscriptions.syncFromStripe).not.toHaveBeenCalled();
  });

  it("hands a pack's paid Checkout to the packs, not to the subscriptions", async () => {
    const event = {
      id: 'evt_3',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_1',
          object: 'checkout.session',
          mode: 'payment',
          subscription: null,
          metadata: { tenantId: 't1', kind: 'message_pack', messages: '1000' },
        },
      },
    };
    await service.handle(...signed(event));
    expect(packs.record).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'evt_3' }),
    );
    expect(retrieve).not.toHaveBeenCalled();
    expect(subscriptions.recordEvent).not.toHaveBeenCalled();
  });

  it('records other events as handled without calling Stripe', async () => {
    await service.handle(
      ...signed({
        id: 'evt_2',
        object: 'event',
        type: 'invoice.finalized',
        data: { object: { id: 'in_1' } },
      }),
    );
    expect(retrieve).not.toHaveBeenCalled();
    expect(subscriptions.recordEvent).toHaveBeenCalledWith({
      id: 'evt_2',
      type: 'invoice.finalized',
    });
  });
});
