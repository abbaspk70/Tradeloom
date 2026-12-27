import {
  Controller,
  Get,
  HttpCode,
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
  ChatLeadQuerySchema,
  ConfirmChatBookingSchema,
  UpdateChatLeadSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  ChatLeadQuery,
  ConfirmChatBookingDto,
  UpdateChatLeadDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ALL_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

/**
 * The chat's leads: the contact forms visitors sent (chat-service, docs/design/chatbot.md § 9).
 * Staff and Admins: answering customers is everyday work. Never API tokens.
 */
@RequiresFeature('chat')
@Roles(...ALL_ROLES)
@Controller('chat/leads')
export class ChatLeadController {
  constructor(
    @Inject(SERVICES.CHAT) private readonly chatClient: ClientProxy,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(ChatLeadQuerySchema) query: ChatLeadQuery,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_LEAD_LIST, {
      tenantId: user.tenantId,
      query,
    });
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_LEAD_GET, {
      tenantId: user.tenantId,
      id,
    });
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ZodBody(UpdateChatLeadSchema) dto: UpdateChatLeadDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_LEAD_UPDATE, {
      tenantId: user.tenantId,
      id,
      userId: user.userId,
      dto,
    });
  }

  /** Confirm booking: the agreed time, optionally emailed to the visitor (step 5c) */
  @Post(':id/booking')
  @HttpCode(200)
  async book(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ZodBody(ConfirmChatBookingSchema) dto: ConfirmChatBookingDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_LEAD_BOOK, {
      tenantId: user.tenantId,
      id,
      userId: user.userId,
      dto,
    });
  }
}
