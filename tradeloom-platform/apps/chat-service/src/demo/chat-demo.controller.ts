import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ChatDemoService } from './chat-demo.service';

// Demo shops' chat (ChatDemoService); super admins only, at the gateway
@Controller()
export class ChatDemoController {
  constructor(private readonly demos: ChatDemoService) {}

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_READ_SITE)
  readSite(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_READ_SITE>,
  ) {
    return this.demos.readSite(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_PAGES)
  pages(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_PAGES>,
  ) {
    return this.demos.pages(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_TRY)
  tryMessage(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_TRY>,
  ) {
    return this.demos.tryMessage(data.tenantId, {
      conversationId: data.conversationId,
      message: data.message,
    });
  }
}
