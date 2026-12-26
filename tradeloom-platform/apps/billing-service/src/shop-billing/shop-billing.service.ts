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
} from '@app/shared';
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
// (card, invoices, cancel); Change plan updates the Stripe subscription with proration.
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
  ) {}

  async get(tenantId: string): Promise<ShopBilling> {
    const subscription = await this.subscriptions.find(tenantId);
    const paysNow = paysThroughStripe(subscription);
    const open = this.account.mode !== 'off';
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
      currency: await this.currencyOf(tenantId, subscription),
      canCheckout: open && canCheckout(subscription),
      canChangePlan: open && paysNow,
      canManage: open && subscription.stripeCustomerId !== null,
      plans: await this.plans.listOffered(),
    };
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
    await this.assertOffered(dto.plan);
    const currency = await this.currencyOf(tenantId, subscription);
    const price = await this.catalog.currentPrice(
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

  /** Another plan or interval for a paying shop: Stripe prorates it on the next invoice */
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
    await this.assertOffered(dto.plan);
    const currency = await this.currencyOf(tenantId, subscription);
    const price = await this.catalog.currentPrice(
      dto.plan,
      currency,
      dto.interval,
    );
    const current = await this.account.api.subscriptions.retrieve(
      subscription.stripeSubscriptionId,
    );
    const item = itemOf(current);
    if (!item) throw new Error('The Stripe subscription has no item');
    const updated = await this.account.api.subscriptions.update(current.id, {
      items: [{ id: item.itemId, price: price.stripePriceId }],
      proration_behavior: 'create_prorations',
      metadata: { tenantId },
    });
    await this.subscriptions.syncFromStripe(updated);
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

  private async assertOffered(planKey: string): Promise<void> {
    const offered = await this.prisma.plan.count({
      where: { key: planKey, offered: true },
    });
    if (offered === 0) {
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

const canCheckout = (subscription: ShopSubscription) =>
  CHECKOUT_STATES.includes(subscription.state) &&
  !paysThroughStripe(subscription);
