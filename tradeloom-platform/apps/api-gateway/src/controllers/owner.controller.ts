import {
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  CreatePlanSchema,
  MESSAGE_PATTERNS,
  OwnerPayingQuerySchema,
  OwnerShopsQuerySchema,
  PlanKeySchema,
  ReorderPlansSchema,
  SERVICES,
  SaveBillingSettingsSchema,
  SavePlanSchema,
  SaveRetentionSettingsSchema,
  SaveOperatorProfileSchema,
  SetPlanPricesSchema,
  SetShopPlanSchema,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreatePlanDto,
  OwnerPayingQuery,
  OwnerShopsQuery,
  ReorderPlansDto,
  SaveBillingSettingsDto,
  SavePlanDto,
  SaveRetentionSettingsDto,
  SaveOperatorProfileDto,
  SetPlanPricesDto,
  SetShopPlanDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodParam, ZodQuery } from '../decorators/zod.decorator';

/**
 * Tradeloom's owner area (docs/design/billing.md § 1): what the operator (super admin)
 * manages across every shop: shops and their plans, the plans and prices, the billing
 * settings, the retention periods. The only routes that read or write across shops; no route accepts API tokens.
 * Signups stay on /signups (SignupReviewController).
 */
@Controller('owner')
@Roles(UserRole.SUPER_ADMIN)
export class OwnerController {
  constructor(
    @Inject(SERVICES.BILLING) private readonly billingClient: ClientProxy,
    @Inject(SERVICES.TENANT) private readonly tenantClient: ClientProxy,
  ) {}

  @Get('shops')
  async shops(@ZodQuery(OwnerShopsQuerySchema) query: OwnerShopsQuery) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.OWNER_SHOP_LIST,
      query,
    );
  }

  /** Income, what paying shops bring, failed payments and cancellations (B6c) */
  @Get('billing')
  async billing() {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.OWNER_BILLING_GET,
      {},
    );
  }

  /** Who pays what: shops with a running Stripe subscription */
  @Get('billing/paying')
  async paying(@ZodQuery(OwnerPayingQuerySchema) query: OwnerPayingQuery) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.OWNER_BILLING_PAYING,
      query,
    );
  }

  @Put('shops/:tenantId/plan')
  async setShopPlan(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @ZodBody(SetShopPlanSchema) dto: SetShopPlanDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.OWNER_SHOP_SET_PLAN,
      {
        tenantId,
        reviewerId: user.userId,
        reviewerTenantId: user.tenantId,
        dto,
      },
    );
  }

  @Get('plans')
  async plans() {
    return sendMessage(this.billingClient, MESSAGE_PATTERNS.PLAN_LIST, {});
  }

  @Post('plans')
  async createPlan(@ZodBody(CreatePlanSchema) dto: CreatePlanDto) {
    return sendMessage(this.billingClient, MESSAGE_PATTERNS.PLAN_CREATE, dto);
  }

  // Before :key, so "order" is not taken for a plan's key
  @Put('plans/order')
  async reorderPlans(@ZodBody(ReorderPlansSchema) dto: ReorderPlansDto) {
    return sendMessage(this.billingClient, MESSAGE_PATTERNS.PLAN_REORDER, dto);
  }

  @Put('plans/:key')
  async updatePlan(
    @ZodParam('key', PlanKeySchema) key: string,
    @ZodBody(SavePlanSchema) dto: SavePlanDto,
  ) {
    return sendMessage(this.billingClient, MESSAGE_PATTERNS.PLAN_UPDATE, {
      key,
      dto,
    });
  }

  @Put('plans/:key/prices')
  async setPrices(
    @ZodParam('key', PlanKeySchema) key: string,
    @ZodBody(SetPlanPricesSchema) dto: SetPlanPricesDto,
  ) {
    return sendMessage(this.billingClient, MESSAGE_PATTERNS.PLAN_SET_PRICES, {
      key,
      dto,
    });
  }

  /** Paying shops on an earlier price of the plan (B6d) */
  @Get('plans/:key/price-moves')
  async priceMoves(@ZodParam('key', PlanKeySchema) key: string) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.PLAN_PRICE_MOVES_GET,
      { key },
    );
  }

  /** Email them now; their Stripe subscriptions move to the current price in 30 days */
  @Post('plans/:key/price-moves')
  async startPriceMoves(@ZodParam('key', PlanKeySchema) key: string) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.PLAN_PRICE_MOVES_START,
      { key },
    );
  }

  @Delete('plans/:key')
  async deletePlan(@ZodParam('key', PlanKeySchema) key: string) {
    return sendMessage(this.billingClient, MESSAGE_PATTERNS.PLAN_DELETE, {
      key,
    });
  }

  @Get('billing-settings')
  async billingSettings() {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.BILLING_SETTINGS_GET,
      {},
    );
  }

  @Put('billing-settings')
  async saveBillingSettings(
    @ZodBody(SaveBillingSettingsSchema) dto: SaveBillingSettingsDto,
  ) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.BILLING_SETTINGS_SAVE,
      dto,
    );
  }

  /** How long rejected signups, ended shops and trade-in customers' data are kept */
  @Get('retention-settings')
  async retentionSettings() {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.RETENTION_SETTINGS_GET,
      {},
    );
  }

  @Put('retention-settings')
  async saveRetentionSettings(
    @ZodBody(SaveRetentionSettingsSchema) dto: SaveRetentionSettingsDto,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.RETENTION_SETTINGS_SAVE,
      dto,
    );
  }

  /** Tradeloom's own company details; read through the public GET /company */
  @Put('company')
  async saveCompany(
    @ZodBody(SaveOperatorProfileSchema) dto: SaveOperatorProfileDto,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.OPERATOR_PROFILE_SAVE,
      dto,
    );
  }
}
