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
  ApproveChatChangeSetSchema,
  CreateChatDraftsSchema,
  ChatChangeSetQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
  sendMessage,
} from '@app/shared';
import type {
  ApproveChatChangeSetDto,
  AuthenticatedUser,
  CreateChatDraftsDto,
  ChatChangeSetQuery,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

/**
 * Chat drafts (docs/design/content-agent.md, design 2f): the bot's questions and answers
 * and a chat-only shop's own services. Admins only, as the Chat screens are: API clients
 * draft (chat:draft) and read (content:read); approve and reject carry no token scope, so
 * a token can never approve.
 */
@RequiresFeature('chat')
@Roles(...ADMIN_ROLES)
@Controller('chat-drafts')
export class ChatDraftController {
  constructor(
    @Inject(SERVICES.CHAT) private readonly chatClient: ClientProxy,
  ) {}

  @ApiTokenScopes('chat:draft')
  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateChatDraftsSchema) dto: CreateChatDraftsDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DRAFTS_CREATE, {
      tenantId: user.tenantId,
      userId: user.userId,
      apiTokenId: user.apiTokenId ?? null,
      dto,
    });
  }

  @ApiTokenScopes('content:read')
  @Get()
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(ChatChangeSetQuerySchema) query: ChatChangeSetQuery,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_CHANGE_SET_FIND_ALL,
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
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_CHANGE_SET_FIND_ONE,
      { tenantId: user.tenantId, id },
    );
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(ApproveChatChangeSetSchema) dto: ApproveChatChangeSetDto,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_CHANGE_SET_APPROVE,
      { tenantId: user.tenantId, id, userId: user.userId, dto },
    );
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_CHANGE_SET_REJECT,
      { tenantId: user.tenantId, id, userId: user.userId },
    );
  }
}
