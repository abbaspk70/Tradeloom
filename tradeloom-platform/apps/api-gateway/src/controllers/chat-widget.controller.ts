import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { Throttle } from '@nestjs/throttler';
import {
  ChatWidgetConfigQuerySchema,
  ChatWidgetFeedbackSchema,
  ChatWidgetLeadSchema,
  ChatWidgetMessageSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  sendMessage,
} from '@app/shared';
import type {
  ChatWidgetConfigQuery,
  ChatWidgetFeedbackDto,
  ChatWidgetLeadDto,
  ChatWidgetMessageDto,
} from '@app/shared';
import { Public } from '../decorators/public.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import {
  WIDGET_CONFIG_THROTTLE,
  WIDGET_FEEDBACK_THROTTLE,
  WIDGET_LEAD_THROTTLE,
  WIDGET_MESSAGE_THROTTLE,
} from '../throttle';

/**
 * The chat widget on a shop's website (docs/design/chatbot.md § 5). No login: the chat
 * key names the shop and chat-service accepts only the shop's allowed websites (the
 * Origin header), its approval, plan and switched-on chat. Any website passes CORS here
 * (cors-origins.ts); rate limits per IP.
 */
@Public()
@Controller('chat/widget')
export class ChatWidgetController {
  constructor(
    @Inject(SERVICES.CHAT) private readonly chatClient: ClientProxy,
  ) {}

  @Get('config')
  @Throttle(WIDGET_CONFIG_THROTTLE)
  async config(
    @ZodQuery(ChatWidgetConfigQuerySchema) query: ChatWidgetConfigQuery,
    @Headers('origin') origin?: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WIDGET_CONFIG, {
      key: query.key,
      origin: origin ?? null,
    });
  }

  @Post('messages')
  @HttpCode(HttpStatus.OK)
  @Throttle(WIDGET_MESSAGE_THROTTLE)
  async message(
    @ZodBody(ChatWidgetMessageSchema) dto: ChatWidgetMessageDto,
    @Headers('origin') origin?: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WIDGET_MESSAGE, {
      key: dto.key,
      origin: origin ?? null,
      conversationId: dto.conversationId,
      message: dto.message,
    });
  }

  @Post('leads')
  @Throttle(WIDGET_LEAD_THROTTLE)
  async lead(
    @ZodBody(ChatWidgetLeadSchema) dto: ChatWidgetLeadDto,
    @Headers('origin') origin?: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WIDGET_LEAD, {
      key: dto.key,
      origin: origin ?? null,
      dto,
    });
  }

  @Post('feedback')
  @HttpCode(HttpStatus.OK)
  @Throttle(WIDGET_FEEDBACK_THROTTLE)
  async feedback(
    @ZodBody(ChatWidgetFeedbackSchema) dto: ChatWidgetFeedbackDto,
    @Headers('origin') origin?: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WIDGET_FEEDBACK, {
      key: dto.key,
      origin: origin ?? null,
      dto,
    });
  }
}
