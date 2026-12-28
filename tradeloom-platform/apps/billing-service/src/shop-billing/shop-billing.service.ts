import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type {
  BillingCurrency,
  BillingRedirect,
  ChangePaidPlanDto,
  ShopBilling,
  StartCheckoutDto,
  SubscriptionState,
  TenantFeature,
} from '@app/shared';
import { MessagePackService, PACK_KIND } from '../packs/message-pack.service';
import { PlanService } from '../plans/plan.service';
import { StripeAccount } from '../stripe/stripe-account';
import { StripeCatalogService } from '../stripe/stripe-catalog.service';
import { itemOf } from '../stripe/stripe-sync';
import {
  SubscriptionService,
  paysThroughStripe,
} from '../subscriptions/subscription.service';

// A shop paying for its plan (docs/design/billing.md § 6, § 7): Settings → Billing, the
// shop's admins. Choose a plan opens Stripe Checkout; Manage billing opens Stripe's portal
// (card, invoices, cancel); Change plan updates the Stripe subscription and invoices the
// prorated difference at once.
// What was paid reaches the shop through Stripe (webhooks, or the API's answer to a plan
// change), never through the browser coming back from Checkout.

/**
 * States that may start paying: a trial, an ended subscription, and a free shop (set by
 * the operator, or approved before trials exist: B4). Pending shops cannot sign in.
 */
const CHECKOUT_STATES: readonly SubscriptionState[] = [
  'trialing',
  'free',
  'ended',
];

/**
 * A trial keeps its remaining days when the shop pays during it: Stripe starts charging at
 * the trial's end. Stripe needs that end at least 48 hours ahead; closer, it charges now.
 */
const MIN_STRIPE_TRIAL_MS = 48 * 60 * 60 * 1000;

/** Settings → Billing, where Stripe sends the admin back */
const BILLING_TAB = '/settings?tab=billing';

type ShopSubscription = Awaited<ReturnType<SubscriptionService['find']>>;

@Injectable()
export class ShopBillingService {
  private readonly logger = new Logger(ShopBillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
    private readonly catalog: StripeCatalogService,
    private readonly plans: PlanService,
    private readonly subscriptions: SubscriptionService,
    private readonly packs: MessagePackService,
  ) {}

  async get(tenantId: string): Promise<ShopBilling> {
    const subscription = await this.subscriptions.find(tenantId);
    const paysNow = paysThroughStripe(subscription);
    const open = this.account.mode !== 'off';
    const currency = await this.currencyOf(tenantId, subscription);
    const [settings, packMessagesThisMonth, features] = await Promise.all([
      this.packSettings(),
      this.packs.thisMonth(tenantId),
      this.featuresOf(tenantId),
    ]);
    return {
      payments: this.account.mode,
      plan: { key: subscription.plan.key, name: subscription.plan.name },
      state: subscription.state,
      price: subscription.planPrice
        ? {
            currency: subscription.planPrice.currency,
            interval: subscription.planPrice.interval,
            amount: subscription.planPrice.amount,
          }
        : null,
      currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
      currency,
      canCheckout: open && canCheckout(subscription),
      canChangePlan: open && paysNow,
      canManage: open && subscription.stripeCustomerId !== null,
      plans: await this.plans.listForShop(tenantId),
      pack: {
        messages: settings.packMessages,
        amount: packPrice(settings, currency),
      },
      canBuyPack: open && canBuyPack(subscription, features),
      packMessagesThisMonth,
    };
  }

  /**
   * Stripe Checkout for one pack of extra chat messages (a one-time payment in the shop's
   * currency, excl. VAT, with an invoice). The pack is written when Stripe's webhook says
   * it was paid, for the month it was paid in.
   */
  async buyPack(tenantId: string, userId: string): Promise<BillingRedirect> {
    const subscription = await this.subscriptions.find(tenantId);
    if (!canBuyPack(subscription, await this.featuresOf(tenantId))) {
      throw new ConflictException(
        'Extra messages need a running plan that includes the chat',
      );
    }
    const settings = await this.packSettings();
    const currency = await this.currencyOf(tenantId, subscription);
    const amount = packPrice(settings, currency);
    const customer = await this.customerFor(tenantId, userId, subscription);
    const messages = settings.packMessages;
    const session = await this.account.api.checkout.sessions.create({
      mode: 'payment',
      customer,
      client_reference_id: tenantId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: currency.toLowerCase(),
            unit_amount: amount,
            tax_behavior: 'exclusive',
            product_data: {
              name: `${messages.toLocaleString('en-GB')} extra chat messages`,
            },
          },
        },
      ],
      metadata: { tenantId, kind: PACK_KIND, messages: String(messages) },
      payment_intent_data: { metadata: { tenantId, kind: PACK_KIND } },
      invoice_creation: { enabled: true },
      billing_address_collection: 'required',
      tax_id_collection: { enabled: true },
      customer_update: { name: 'auto', address: 'auto' },
      success_url: this.account.appLink(`${BILLING_TAB}&pack=done`),
      cancel_url: this.account.appLink(BILLING_TAB),
    });
    if (!session.url) throw new Error('Stripe Checkout returned no address');
    this.logger.log({
      event: 'pack_checkout_started',
      tenantId,
      userId,
      messages,
      currency,
    });
    return { url: session.url };
  }

  /** Stripe Checkout for an offered plan, in the shop's currency */
  async startCheckout(
    tenantId: string,
    userId: string,
    dto: StartCheckoutDto,
    now = new Date(),
  ): Promise<BillingRedirect> {
    const subscription = await this.subscriptions.find(tenantId);
    if (!canCheckout(subscription)) {
      throw new ConflictException(
        subscription.state === 'pending'
          ? 'The shop is waiting for approval'
          : 'The shop already pays: use Change plan',
      );
    }
    await this.assertCanPayFor(tenantId, dto.plan);
    const currency = await this.currencyOf(tenantId, subscription);
    const price = await this.catalog.currentPrice(
      tenantId,
      dto.plan,
      currency,
      dto.interval,
    );
    const customer = await this.customerFor(tenantId, userId, subscription);
    const trialEnd = remainingTrialEnd(subscription, now);
    const session = await this.account.api.checkout.sessions.create({
      mode: 'subscription',
      customer,
      client_reference_id: tenantId,
      line_items: [{ price: price.stripePriceId, quantity: 1 }],
      subscription_data: {
        metadata: { tenantId },
        ...(trialEnd && { trial_end: trialEnd }),
      },
      metadata: { tenantId },
      billing_address_collection: 'required',
      tax_id_collection: { enabled: true },
      customer_update: { name: 'auto', address: 'auto' },
      success_url: this.account.appLink(`${BILLING_TAB}&checkout=done`),
      cancel_url: this.account.appLink(BILLING_TAB),
    });
    if (!session.url) throw new Error('Stripe Checkout returned no address');
    this.logger.log({
      event: 'checkout_started',
      tenantId,
      userId,
      planKey: dto.plan,
      currency,
      interval: dto.interval,
      trialEnd,
    });
    return { url: session.url };
  }

  /** Stripe's customer portal: card, invoices and receipts, cancel */
  async openPortal(tenantId: string): Promise<BillingRedirect> {
    const subscription = await this.subscriptions.find(tenantId);
    if (!subscription.stripeCustomerId) {
      throw new ConflictException('The shop has not paid yet');
    }
    const configuration = await this.catalog.portalConfiguration();
    const session = await this.account.api.billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      configuration,
      return_url: this.account.appLink(BILLING_TAB),
    });
    return { url: session.url };
  }

  /**
   * Another plan or interval for a paying shop. The prorated difference is invoiced at once:
   * on the next invoice, a yearly plan, or a move to yearly (Stripe starts a new period
   * without an invoice), would run unpaid for up to a year. A card that is declined leaves
   * the plan as it was (Stripe keeps the change pending and drops it).
   */
  async changePlan(
    tenantId: string,
    userId: string,
    dto: ChangePaidPlanDto,
  ): Promise<ShopBilling> {
    const subscription = await this.subscriptions.find(tenantId);
    if (
      !paysThroughStripe(subscription) ||
      !subscription.stripeSubscriptionId
    ) {
      throw new ConflictException('The shop does not pay yet: choose a plan');
    }
    if (
      subscription.planKey === dto.plan &&
      subscription.interval === dto.interval
    ) {
      throw new BadRequestException('The shop already has this plan');
    }
    await this.assertCanPayFor(tenantId, dto.plan);
    const currency = await this.currencyOf(tenantId, subscription);
    const price = await this.catalog.currentPrice(
      tenantId,
      dto.plan,
      currency,
      dto.interval,
    );
    const current = await this.account.api.subscriptions.retrieve(
      subscription.stripeSubscriptionId,
    );
    const item = itemOf(current);
    if (!item) throw new Error('The Stripe subscription has no item');
    // metadata.tenantId is set at Checkout; a pending update takes no metadata
    const updated = await this.account.api.subscriptions.update(current.id, {
      items: [{ id: item.itemId, price: price.stripePriceId }],
      proration_behavior: 'always_invoice',
      payment_behavior: 'pending_if_incomplete',
    });
    await this.subscriptions.syncFromStripe(updated);
    if (updated.pending_update) {
      this.logger.warn({
        event: 'paid_plan_change_unpaid',
        tenantId,
        userId,
        planKey: dto.plan,
        interval: dto.interval,
      });
      throw new ConflictException(
        'The card was declined, so the plan was not changed. Update the card in Manage billing and try again',
      );
    }
    this.logger.log({
      event: 'paid_plan_changed',
      tenantId,
      userId,
      from: subscription.planKey,
      planKey: dto.plan,
      interval: dto.interval,
    });
    return this.get(tenantId);
  }

  /**
   * The currency of the shop's payments: the one it pays in (Stripe keeps a customer's
   * currency after its first payment), else SEK for a shop working in kronor and EUR
   * for everyone else.
   */
  private async currencyOf(
    tenantId: string,
    subscription: ShopSubscription,
  ): Promise<BillingCurrency> {
    if (subscription.currency) return subscription.currency;
    const profile = await this.prisma.businessProfile.findUnique({
      where: { tenantId },
      select: { currency: true },
    });
    return (profile?.currency ?? 'SEK') === 'SEK' ? 'SEK' : 'EUR';
  }

  /** The shop's Stripe customer, made with its name and the admin's email the first time */
  private async customerFor(
    tenantId: string,
    userId: string,
    subscription: ShopSubscription,
  ): Promise<string> {
    if (subscription.stripeCustomerId) return subscription.stripeCustomerId;
    const [tenant, admin] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { name: true },
      }),
      this.prisma.user.findFirst({
        where: { id: userId, tenantId },
        select: { email: true },
      }),
    ]);
    const customer = await this.account.api.customers.create(
      {
        name: tenant.name,
        ...(admin && { email: admin.email }),
        metadata: { tenantId },
      },
      // Per admin: two admins at once make two customers, and the first saved is kept
      { idempotencyKey: `customer-${tenantId}-${userId}` },
    );
    const saved = await this.subscriptions.linkCustomer(tenantId, customer.id);
    this.logger.log({ event: 'stripe_customer_created', tenantId });
    return saved;
  }

  private packSettings() {
    return this.prisma.billingSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { packMessages: true, packPriceSek: true, packPriceEur: true },
    });
  }

  private async featuresOf(tenantId: string): Promise<TenantFeature[]> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { features: true },
    });
    return tenant.features;
  }

  private async assertCanPayFor(
    tenantId: string,
    planKey: string,
  ): Promise<void> {
    if (!(await this.plans.canPayFor(tenantId, planKey))) {
      throw new BadRequestException(`Plan '${planKey}' cannot be chosen`);
    }
  }
}

/** The trial's end in Stripe's seconds, when the shop pays during a trial far enough from it */
function remainingTrialEnd(
  subscription: ShopSubscription,
  now: Date,
): number | null {
  if (subscription.state !== 'trialing' || !subscription.trialEndsAt) {
    return null;
  }
  const end = subscription.trialEndsAt.getTime();
  return end - now.getTime() >= MIN_STRIPE_TRIAL_MS
    ? Math.floor(end / 1000)
    : null;
}

/** States whose plan is running: a trial, paying (also a failed payment) or free */
const PACK_STATES: readonly SubscriptionState[] = [
  'trialing',
  'active',
  'past_due',
  'free',
];

const canBuyPack = (
  subscription: ShopSubscription,
  features: TenantFeature[],
) => PACK_STATES.includes(subscription.state) && features.includes('chat');

const packPrice = (
  settings: { packPriceSek: number; packPriceEur: number },
  currency: BillingCurrency,
) => (currency === 'SEK' ? settings.packPriceSek : settings.packPriceEur);

const canCheckout = (subscription: ShopSubscription) =>
  CHECKOUT_STATES.includes(subscription.state) &&
  !paysThroughStripe(subscription);
