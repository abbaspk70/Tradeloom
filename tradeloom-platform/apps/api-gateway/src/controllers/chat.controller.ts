import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  MESSAGE_PATTERNS,
  SERVICES,
  ChatTryMessageSchema,
  SaveChatSettingsSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  ChatTryMessageDto,
  SaveChatSettingsDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';
import { ZodBody } from '../decorators/zod.decorator';

/**
 * The shop's chatbot: settings, public keys and the knowledge copy (chat-service, docs/design/chatbot.md).
 * Admins of shops whose plan has `chat`; never API tokens.
 */
@RequiresFeature('chat')
@Roles(...ADMIN_ROLES)
@Controller('chat')
export class ChatController {
  constructor(
    @Inject(SERVICES.CHAT) private readonly chatClient: ClientProxy,
  ) {}

  @Get('settings')
  async getSettings(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_SETTINGS_GET, {
      tenantId: user.tenantId,
    });
  }

  @Put('settings')
  async saveSettings(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SaveChatSettingsSchema) dto: SaveChatSettingsDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_SETTINGS_SAVE, {
      tenantId: user.tenantId,
      dto,
    });
  }

  @Get('keys')
  async listKeys(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_KEY_LIST, {
      tenantId: user.tenantId,
    });
  }

  @Post('keys')
  async createKey(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_KEY_CREATE, {
      tenantId: user.tenantId,
    });
  }

  @Post('keys/:id/revoke')
  @HttpCode(HttpStatus.OK)
  async revokeKey(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_KEY_REVOKE, {
      tenantId: user.tenantId,
      id,
    });
  }

  @Get('knowledge')
  async knowledgeSummary(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_KNOWLEDGE_SUMMARY,
      { tenantId: user.tenantId },
    );
  }

  @Post('knowledge/rebuild')
  @HttpCode(HttpStatus.ACCEPTED)
  async rebuildKnowledge(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_KNOWLEDGE_REBUILD,
      { tenantId: user.tenantId },
    );
  }

  @Get('usage')
  async usage(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_USAGE, {
      tenantId: user.tenantId,
    });
  }

  // Try it: the shop's admins talk to their own bot (counted in the month's usage)
  @Post('try')
  @HttpCode(HttpStatus.OK)
  async tryMessage(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ChatTryMessageSchema) dto: ChatTryMessageDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_REPLY, {
      tenantId: user.tenantId,
      channel: 'try',
      conversationId: dto.conversationId,
      message: dto.message,
    });
  }
}
