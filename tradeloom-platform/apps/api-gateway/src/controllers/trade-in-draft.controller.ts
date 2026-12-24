import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  ApproveTradeInChangeSetSchema,
  CreateTradeInDraftsSchema,
  TradeInChangeSetQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  ApproveTradeInChangeSetDto,
  AuthenticatedUser,
  CreateTradeInDraftsDto,
  TradeInChangeSetQuery,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

/**
 * Trade-in drafts (docs/design/content-agent.md, designs 2d and 2e): a device's whole
 * new price list, its own page texts, or the shared page templates and FAQ. API clients draft (tradein:draft), everyone in the tenant reads, only
 * admins approve or reject. Approve and reject carry no token scope, so a token can
 * never approve.
 */
@RequiresFeature('trade_in')
@Controller('trade-in-drafts')
export class TradeInDraftController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  @ApiTokenScopes('tradein:draft')
  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateTradeInDraftsSchema) dto: CreateTradeInDraftsDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_DRAFTS_CREATE,
      {
        tenantId: user.tenantId,
        userId: user.userId,
        apiTokenId: user.apiTokenId ?? null,
        dto,
      },
    );
  }

  @ApiTokenScopes('content:read')
  @Get()
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(TradeInChangeSetQuerySchema) query: TradeInChangeSetQuery,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_FIND_ALL,
      { tenantId: user.tenantId, ...query },
    );
  }

  @ApiTokenScopes('content:read')
  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_FIND_ONE,
      { tenantId: user.tenantId, id },
    );
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(ApproveTradeInChangeSetSchema) dto: ApproveTradeInChangeSetDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_APPROVE,
      { tenantId: user.tenantId, id, userId: user.userId, dto },
    );
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_REJECT,
      { tenantId: user.tenantId, id, userId: user.userId },
    );
  }
}
