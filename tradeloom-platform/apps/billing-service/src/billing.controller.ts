import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { BillingSettingsService } from './plans/billing-settings.service';
import { OwnerBillingService } from './owner/owner-billing.service';
import { OwnerShopsService } from './owner/owner-shops.service';
import { PlanService } from './plans/plan.service';
import { PriceMoveService } from './price-moves/price-move.service';
import { ShopBillingService } from './shop-billing/shop-billing.service';
import { StripeWebhookService } from './stripe/stripe-webhook.service';
import { SubscriptionService } from './subscriptions/subscription.service';

// billing-service's TCP handlers (docs/design/billing.md): the public plan list, the owner
// area (super admins, checked at the gateway), the shop's own billing (its admins, by the
// payload's tenantId) and Stripe's webhooks (signature checked here).
@Controller()
export class BillingController {
  constructor(
    private readonly plans: PlanService,
    private readonly settings: BillingSettingsService,
    private readonly subscriptions: SubscriptionService,
    private readonly shops: OwnerShopsService,
    private readonly ownerBilling: OwnerBillingService,
    private readonly shopBilling: ShopBillingService,
    private readonly stripeWebhooks: StripeWebhookService,
    private readonly priceMoves: PriceMoveService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.PLAN_LIST_OFFERED)
  listOffered() {
    return this.plans.listOffered();
  }

  @MessagePattern(MESSAGE_PATTERNS.PLAN_LIST)
  listPlans() {
    return this.plans.list();
  }

  @MessagePattern(MESSAGE_PATTERNS.PLAN_CREATE)
  createPlan(
    @Payload() dto: MessagePayload<typeof MESSAGE_PATTERNS.PLAN_CREATE>,
  ) {
    return this.plans.create(dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.PLAN_UPDATE)
  updatePlan(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.PLAN_UPDATE>,
  ) {
    return this.plans.update(data.key, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.PLAN_DELETE)
  deletePlan(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.PLAN_DELETE>,
  ) {
    return this.plans.delete(data.key);
  }

  @MessagePattern(MESSAGE_PATTERNS.PLAN_SET_PRICES)
  setPrices(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.PLAN_SET_PRICES>,
  ) {
    return this.plans.setPrices(data.key, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.PLAN_REORDER)
  reorderPlans(
    @Payload() dto: MessagePayload<typeof MESSAGE_PATTERNS.PLAN_REORDER>,
  ) {
    return this.plans.reorder(dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.BILLING_SETTINGS_GET)
  getSettings() {
    return this.settings.get();
  }

  @MessagePattern(MESSAGE_PATTERNS.BILLING_SETTINGS_SAVE)
  saveSettings(
    @Payload()
    dto: MessagePayload<typeof MESSAGE_PATTERNS.BILLING_SETTINGS_SAVE>,
  ) {
    return this.settings.save(dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.OWNER_SHOP_LIST)
  listShops(
    @Payload() query: MessagePayload<typeof MESSAGE_PATTERNS.OWNER_SHOP_LIST>,
  ) {
    return this.shops.list(query);
  }

  @MessagePattern(MESSAGE_PATTERNS.PLAN_PRICE_MOVES_GET)
  listPriceMoves(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.PLAN_PRICE_MOVES_GET>,
  ) {
    return this.priceMoves.list(data.key);
  }

  @MessagePattern(MESSAGE_PATTERNS.PLAN_PRICE_MOVES_START)
  startPriceMoves(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.PLAN_PRICE_MOVES_START>,
  ) {
    return this.priceMoves.start(data.key);
  }

  @MessagePattern(MESSAGE_PATTERNS.OWNER_BILLING_GET)
  getOwnerBilling() {
    return this.ownerBilling.overview();
  }

  @MessagePattern(MESSAGE_PATTERNS.OWNER_BILLING_PAYING)
  listPaying(
    @Payload()
    query: MessagePayload<typeof MESSAGE_PATTERNS.OWNER_BILLING_PAYING>,
  ) {
    return this.ownerBilling.paying(query);
  }

  @MessagePattern(MESSAGE_PATTERNS.OWNER_SHOP_SET_PLAN)
  setShopPlan(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.OWNER_SHOP_SET_PLAN>,
  ) {
    return this.subscriptions.setPlan(data.tenantId, data, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.BILLING_SHOP_GET)
  shopBillingGet(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.BILLING_SHOP_GET>,
  ) {
    return this.shopBilling.get(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.BILLING_CHECKOUT_START)
  startCheckout(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.BILLING_CHECKOUT_START>,
  ) {
    return this.shopBilling.startCheckout(data.tenantId, data.userId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.BILLING_PORTAL_OPEN)
  openPortal(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.BILLING_PORTAL_OPEN>,
  ) {
    return this.shopBilling.openPortal(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.BILLING_PACK_BUY)
  buyPack(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.BILLING_PACK_BUY>,
  ) {
    return this.shopBilling.buyPack(data.tenantId, data.userId);
  }

  @MessagePattern(MESSAGE_PATTERNS.BILLING_PLAN_CHANGE)
  changePaidPlan(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.BILLING_PLAN_CHANGE>,
  ) {
    return this.shopBilling.changePlan(data.tenantId, data.userId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.BILLING_STRIPE_WEBHOOK)
  stripeWebhook(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.BILLING_STRIPE_WEBHOOK>,
  ) {
    return this.stripeWebhooks.handle(data.payload, data.signature);
  }
}
