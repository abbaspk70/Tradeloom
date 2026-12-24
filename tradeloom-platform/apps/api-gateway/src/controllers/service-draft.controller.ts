import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  ApproveServiceChangeSetSchema,
  ServiceChangeSetQuerySchema,
  CreateServiceDraftsSchema,
  EditServiceDraftSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  EditServiceDraftDto,
  ApproveServiceChangeSetDto,
  AuthenticatedUser,
  ServiceChangeSetQuery,
  CreateServiceDraftsDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

/**
 * Service drafts (docs/design/content-agent.md, design 2b): changes to existing services,
 * service types and options: API clients draft
 * (services:draft; price fields also prices:draft, checked by service-service), everyone in the tenant reads, only admins approve or reject.
 * Approve and reject carry no token scope, so a token can never approve.
 */
@RequiresFeature('catalog')
@Controller('service-drafts')
export class ServiceDraftController {
  constructor(
    @Inject(SERVICES.SERVICE) private readonly serviceClient: ClientProxy,
  ) {}

  @ApiTokenScopes('services:draft')
  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateServiceDraftsSchema) dto: CreateServiceDraftsDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_DRAFTS_CREATE,
      {
        tenantId: user.tenantId,
        userId: user.userId,
        apiTokenId: user.apiTokenId ?? null,
        // A signed-in person drafts anything; a token only what its scopes allow
        apiTokenScopes: user.apiTokenId ? (user.apiTokenScopes ?? []) : null,
        dto,
      },
    );
  }

  @ApiTokenScopes('content:read')
  @Get()
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(ServiceChangeSetQuerySchema) query: ServiceChangeSetQuery,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_CHANGE_SET_FIND_ALL,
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
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_CHANGE_SET_FIND_ONE,
      { tenantId: user.tenantId, id },
    );
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(ApproveServiceChangeSetSchema) dto: ApproveServiceChangeSetDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_CHANGE_SET_APPROVE,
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
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_CHANGE_SET_REJECT,
      { tenantId: user.tenantId, id, userId: user.userId },
    );
  }

  // An admin edits a draft before approving; no scope, so tokens never edit
  @Put(':id/drafts/:draftId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async editDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('draftId') draftId: string,
    @ZodBody(EditServiceDraftSchema) dto: EditServiceDraftDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_DRAFT_EDIT,
      {
        tenantId: user.tenantId,
        id,
        draftId,
        userId: user.userId,
        dto,
      },
    );
  }
}
