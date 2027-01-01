import { Controller, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { Throttle } from '@nestjs/throttler';
import {
  DemoInterestSchema,
  DemoLinkAskSchema,
  DemoLinkOpenSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  sendMessage,
} from '@app/shared';
import type {
  DemoInterestDto,
  DemoLinkAskDto,
  DemoLinkOpenDto,
} from '@app/shared';
import { Public } from '../decorators/public.decorator';
import { ZodBody } from '../decorators/zod.decorator';
import {
  DEMO_LINK_PAGE_THROTTLE,
  WIDGET_LEAD_THROTTLE,
  WIDGET_MESSAGE_THROTTLE,
} from '../throttle';

/**
 * A demo's page (docs/design/go-to-market.md → M3b): the prospect tries their own bot from a
 * link the operator emailed. No login: the link's secret, in each body (it is in the page
 * address's fragment, never in a URL a server logs), names the demo, and chat-service
 * answers only while the shop is a demo; answers count in the Demo plan's allowance. Rate
 * limits per IP, as the widget's.
 */
@Public()
@Controller('demo-link')
export class DemoLinkController {
  constructor(
    @Inject(SERVICES.CHAT) private readonly chatClient: ClientProxy,
  ) {}

  @Post('page')
  @HttpCode(HttpStatus.OK)
  @Throttle(DEMO_LINK_PAGE_THROTTLE)
  async page(@ZodBody(DemoLinkOpenSchema) dto: DemoLinkOpenDto) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_LINK_PAGE, {
      secret: dto.secret,
    });
  }

  @Post('ask')
  @HttpCode(HttpStatus.OK)
  @Throttle(WIDGET_MESSAGE_THROTTLE)
  async ask(@ZodBody(DemoLinkAskSchema) dto: DemoLinkAskDto) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_DEMO_LINK_ASK, {
      secret: dto.secret,
      conversationId: dto.conversationId,
      message: dto.message,
    });
  }

  @Post('interest')
  @HttpCode(HttpStatus.OK)
  @Throttle(WIDGET_LEAD_THROTTLE)
  async interest(@ZodBody(DemoInterestSchema) dto: DemoInterestDto) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_DEMO_LINK_INTEREST,
      { dto },
    );
  }
}
