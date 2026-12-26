import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { BillingSettingsService } from './plans/billing-settings.service';
import { OwnerShopsService } from './owner/owner-shops.service';
import { PlanService } from './plans/plan.service';
import { SubscriptionService } from './subscriptions/subscription.service';

// billing-service's TCP handlers (docs/design/billing.md). Everything but the public plan
// list is the owner area: super admins only, checked at the gateway.
@Controller()
export class BillingController {
  constructor(
    private readonly plans: PlanService,
    private readonly settings: BillingSettingsService,
    private readonly subscriptions: SubscriptionService,
    private readonly shops: OwnerShopsService,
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

  @MessagePattern(MESSAGE_PATTERNS.OWNER_SHOP_SET_PLAN)
  setShopPlan(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.OWNER_SHOP_SET_PLAN>,
  ) {
    return this.subscriptions.setPlan(data.tenantId, data, data.dto);
  }
}
