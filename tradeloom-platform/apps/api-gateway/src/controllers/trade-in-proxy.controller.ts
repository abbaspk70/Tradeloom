import { Controller, Get, Inject, Post } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  AppProxyQuerySchema,
  CreateTradeInRequestSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  sendMessage,
} from '@app/shared';
import type {
  AppProxyPingResponse,
  AppProxyQuery,
  CreateTradeInRequestDto,
} from '@app/shared';
import { Public } from '../decorators/public.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

// The store's trade-in requests through the Shopify app proxy (phoneneed.se/apps/trade-in
// → /api/trade-in/proxy, docs/design/trade-in.md step 4). No login: integration-service
// accepts only requests Shopify signed with the shop's app secret and names their tenant.
@Public()
@Controller('trade-in/proxy')
export class TradeInProxyController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  // Answers once the shop's app secret is saved and verifies the signature
  @Get()
  async ping(
    @ZodQuery(AppProxyQuerySchema) query: AppProxyQuery,
  ): Promise<AppProxyPingResponse> {
    await sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_APP_PROXY_VERIFY,
      { query },
    );
    return { ok: true };
  }

  // A customer's sale basket; the offers are recalculated before it is stored
  @Post()
  async create(
    @ZodQuery(AppProxyQuerySchema) query: AppProxyQuery,
    @ZodBody(CreateTradeInRequestSchema) dto: CreateTradeInRequestDto,
  ) {
    const { tenantId } = await sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_APP_PROXY_VERIFY,
      { query },
    );
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_REQUEST_CREATE,
      {
        tenantId,
        shopifyCustomerId: query.logged_in_customer_id || null,
        dto,
      },
    );
  }
}
