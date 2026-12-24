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
  ApproveEntityChangeSetSchema,
  CreateEntityDraftsSchema,
  EntityChangeSetQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  ApproveEntityChangeSetDto,
  AuthenticatedUser,
  CreateEntityDraftsDto,
  EntityChangeSetQuery,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

/**
 * Entity drafts (docs/design/content-agent.md, design 2c): new entities. API clients
 * draft (entities:draft), everyone in the tenant reads, only admins approve or reject.
 * Approve and reject carry no token scope, so a token can never approve.
 */
@RequiresFeature('catalog')
@Controller('entity-drafts')
export class EntityDraftController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  @ApiTokenScopes('entities:draft')
  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateEntityDraftsSchema) dto: CreateEntityDraftsDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_DRAFTS_CREATE,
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
    @ZodQuery(EntityChangeSetQuerySchema) query: EntityChangeSetQuery,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_CHANGE_SET_FIND_ALL,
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
      MESSAGE_PATTERNS.ENTITY_CHANGE_SET_FIND_ONE,
      { tenantId: user.tenantId, id },
    );
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(ApproveEntityChangeSetSchema) dto: ApproveEntityChangeSetDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_CHANGE_SET_APPROVE,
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
      MESSAGE_PATTERNS.ENTITY_CHANGE_SET_REJECT,
      { tenantId: user.tenantId, id, userId: user.userId },
    );
  }
}
