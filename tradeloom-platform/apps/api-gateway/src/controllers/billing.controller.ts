import { Controller, Get, Inject, Post, Put } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ChangePaidPlanSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  StartCheckoutSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  ChangePaidPlanDto,
  StartCheckoutDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { ZodBody } from '../decorators/zod.decorator';

/**
 * Settings → Billing (docs/design/billing.md § 6, § 7): the shop's plan and what it pays,
 * Stripe Checkout, Stripe's customer portal and plan changes. Admins only; part of every
 * plan, so a shop whose subscription ended can still pay. API tokens are refused.
 */
@Controller('billing')
@Roles(...ADMIN_ROLES)
export class BillingController {
  constructor(
    @Inject(SERVICES.BILLING) private readonly billingClient: ClientProxy,
  ) {}

  @Get()
  async get(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.billingClient, MESSAGE_PATTERNS.BILLING_SHOP_GET, {
      tenantId: user.tenantId,
    });
  }

  @Post('checkout')
  async checkout(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(StartCheckoutSchema) dto: StartCheckoutDto,
  ) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.BILLING_CHECKOUT_START,
      { tenantId: user.tenantId, userId: user.userId, dto },
    );
  }

  @Post('portal')
  async portal(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.BILLING_PORTAL_OPEN,
      { tenantId: user.tenantId },
    );
  }

  /** Checkout for one pack of extra chat messages this month */
  @Post('pack')
  async buyPack(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.billingClient, MESSAGE_PATTERNS.BILLING_PACK_BUY, {
      tenantId: user.tenantId,
      userId: user.userId,
    });
  }

  @Put('plan')
  async changePlan(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ChangePaidPlanSchema) dto: ChangePaidPlanDto,
  ) {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.BILLING_PLAN_CHANGE,
      { tenantId: user.tenantId, userId: user.userId, dto },
    );
  }
}
