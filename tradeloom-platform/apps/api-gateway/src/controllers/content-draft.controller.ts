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
  ApproveContentChangeSetSchema,
  ContentChangeSetQuerySchema,
  CreateContentDraftsSchema,
  EditContentDraftSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  EditContentDraftDto,
  ApproveContentChangeSetDto,
  AuthenticatedUser,
  ContentChangeSetQuery,
  CreateContentDraftsDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

/**
 * Content drafts (docs/design/content-agent.md, design 2): API clients draft
 * (pages:draft), everyone in the tenant reads, only admins approve or reject.
 * Approve and reject carry no token scope, so a token can never approve.
 */
@RequiresFeature('catalog')
@Controller('content-drafts')
export class ContentDraftController {
  constructor(
    @Inject(SERVICES.NODE) private readonly nodeClient: ClientProxy,
  ) {}

  @ApiTokenScopes('pages:draft')
  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateContentDraftsSchema) dto: CreateContentDraftsDto,
  ) {
    return sendMessage(
      this.nodeClient,
      MESSAGE_PATTERNS.CONTENT_DRAFTS_CREATE,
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
    @ZodQuery(ContentChangeSetQuerySchema) query: ContentChangeSetQuery,
  ) {
    return sendMessage(
      this.nodeClient,
      MESSAGE_PATTERNS.CONTENT_CHANGE_SET_FIND_ALL,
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
      this.nodeClient,
      MESSAGE_PATTERNS.CONTENT_CHANGE_SET_FIND_ONE,
      { tenantId: user.tenantId, id },
    );
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(ApproveContentChangeSetSchema) dto: ApproveContentChangeSetDto,
  ) {
    return sendMessage(
      this.nodeClient,
      MESSAGE_PATTERNS.CONTENT_CHANGE_SET_APPROVE,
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
      this.nodeClient,
      MESSAGE_PATTERNS.CONTENT_CHANGE_SET_REJECT,
      { tenantId: user.tenantId, id, userId: user.userId },
    );
  }

  // An admin edits a page change before approving; no scope, so tokens never edit
  @Put(':id/drafts/:draftId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async editDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('draftId') draftId: string,
    @ZodBody(EditContentDraftSchema) dto: EditContentDraftDto,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.CONTENT_DRAFT_EDIT, {
      tenantId: user.tenantId,
      id,
      draftId,
      userId: user.userId,
      dto,
    });
  }
}
