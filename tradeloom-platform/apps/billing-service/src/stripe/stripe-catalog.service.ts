import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService, getErrorMessage, apiError } from '@app/shared';
import type { BillingCurrency, BillingInterval } from '@app/shared';
import type { PlanPrice } from '@prisma/client';
import { StripeAccount } from './stripe-account';

/** A plan's current price with its Stripe price */
export interface PayablePrice {
  id: string;
  planKey: string;
  currency: BillingCurrency;
  interval: BillingInterval;
  amount: number;
  stripePriceId: string;
}

// Tradeloom's plans in Stripe (docs/design/billing.md § 2, § 6): a Stripe product per plan
// and a Stripe price per PlanPrice, made the first time a shop pays it, so the Plans screen
// never needs Stripe's dashboard and a new amount (a new PlanPrice) becomes a new Stripe
// price. Idempotency keys make two shops paying at once share one product and price.

@Injectable()
export class StripeCatalogService {
  private readonly logger = new Logger(StripeCatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
  ) {}

  /**
   * What this shop pays for the plan in this currency and interval: its own current price
   * (B6b), else the plan's; made in Stripe if new
   */
  async currentPrice(
    tenantId: string,
    planKey: string,
    currency: BillingCurrency,
    interval: BillingInterval,
  ): Promise<PayablePrice> {
    const slot = { planKey, currency, interval, current: true };
    const price =
      (await this.prisma.planPrice.findFirst({
        where: { ...slot, tenantId },
      })) ??
      (await this.prisma.planPrice.findFirst({
        where: { ...slot, tenantId: null },
      }));
    if (!price) {
      throw new BadRequestException(
        apiError('noPriceInCurrency', { interval, currency }),
      );
    }
    return this.payable(price);
  }

  /** This price row with its Stripe price, made in Stripe if new */
  async payable(price: PlanPrice): Promise<PayablePrice> {
    const { planKey, currency, interval } = price;
    if (price.stripePriceId) {
      return { ...price, stripePriceId: price.stripePriceId };
    }
    const productId = await this.productFor(planKey);
    const created = await this.account.api.prices.create(
      {
        product: productId,
        currency: currency.toLowerCase(),
        unit_amount: price.amount,
        recurring: { interval },
        tax_behavior: 'exclusive',
        metadata: {
          planPriceId: price.id,
          planKey,
          ...(price.tenantId && { ownPriceOf: price.tenantId }),
        },
      },
      { idempotencyKey: `plan-price-${price.id}` },
    );
    await this.prisma.planPrice.updateMany({
      where: { id: price.id, stripePriceId: null },
      data: { stripePriceId: created.id },
    });
    this.logger.log({
      event: 'stripe_price_created',
      planKey,
      planPriceId: price.id,
      stripePriceId: created.id,
      own: price.tenantId !== null,
    });
    const saved = await this.prisma.planPrice.findUniqueOrThrow({
      where: { id: price.id },
    });
    return { ...saved, stripePriceId: saved.stripePriceId ?? created.id };
  }

  /** A renamed plan's Stripe product gets the new name (shown on Checkout and invoices) */
  async renameProduct(planKey: string): Promise<void> {
    const plan = await this.prisma.plan.findUnique({ where: { key: planKey } });
    if (!plan?.stripeProductId || this.account.mode === 'off') return;
    try {
      await this.account.api.products.update(plan.stripeProductId, {
        name: plan.name,
      });
    } catch (error) {
      // The plan is saved; only Stripe's copy of its name is behind until the next rename
      this.logger.warn({
        event: 'stripe_product_rename_failed',
        planKey,
        error: getErrorMessage(error),
      });
    }
  }

  /** The customer portal's settings: card, invoices, cancel at the period's end */
  async portalConfiguration(): Promise<string> {
    const settings = await this.prisma.billingSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { stripePortalConfigId: true },
    });
    if (settings.stripePortalConfigId) return settings.stripePortalConfigId;
    const configuration =
      await this.account.api.billingPortal.configurations.create(
        {
          features: {
            invoice_history: { enabled: true },
            payment_method_update: { enabled: true },
            customer_update: {
              enabled: true,
              allowed_updates: ['email', 'address', 'name', 'tax_id'],
            },
            // Plan changes are made in Tradeloom, so features change in one place
            subscription_update: { enabled: false },
            subscription_cancel: { enabled: true, mode: 'at_period_end' },
          },
        },
        { idempotencyKey: 'portal-configuration-v1' },
      );
    await this.prisma.billingSettings.updateMany({
      where: { id: 1, stripePortalConfigId: null },
      data: { stripePortalConfigId: configuration.id },
    });
    this.logger.log({
      event: 'stripe_portal_configured',
      configurationId: configuration.id,
    });
    return configuration.id;
  }

  private async productFor(planKey: string): Promise<string> {
    const plan = await this.prisma.plan.findUniqueOrThrow({
      where: { key: planKey },
    });
    if (plan.stripeProductId) return plan.stripeProductId;
    const product = await this.account.api.products.create(
      { name: plan.name, metadata: { planKey } },
      { idempotencyKey: `plan-product-${planKey}` },
    );
    await this.prisma.plan.updateMany({
      where: { key: planKey, stripeProductId: null },
      data: { stripeProductId: product.id },
    });
    const saved = await this.prisma.plan.findUniqueOrThrow({
      where: { key: planKey },
      select: { stripeProductId: true },
    });
    return saved.stripeProductId ?? product.id;
  }
}
