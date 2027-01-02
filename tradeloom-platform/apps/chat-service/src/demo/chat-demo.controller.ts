import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ChatDemoLinkService } from './chat-demo-link.service';
import { ChatDemoService } from './chat-demo.service';

// Demo shops' chat (ChatDemoService); super admins only, at the gateway
@Controller()
export class ChatDemoController {
  constructor(
    private readonly demos: ChatDemoService,
    private readonly links: ChatDemoLinkService,
  ) {}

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

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_SERVICES)
  services(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_SERVICES>,
  ) {
    return this.demos.services(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_SERVICE_IMPORT)
  importServices(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_SERVICE_IMPORT>,
  ) {
    return this.demos.importServices(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_LINK_MAKE)
  makeLink(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_LINK_MAKE>,
  ) {
    return this.links.make(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_LINK_OFF)
  linkOff(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_LINK_OFF>,
  ) {
    return this.links.off(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_LINK_STATE)
  linkState(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_LINK_STATE>,
  ) {
    return this.links.state(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_SUGGESTIONS)
  suggestions(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_SUGGESTIONS>,
  ) {
    return this.links.setSuggestions(data.tenantId, data.suggestions);
  }

  // The demo's page: public at the gateway, the link's secret decides the shop
  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_LINK_PAGE)
  linkPage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_LINK_PAGE>,
  ) {
    return this.links.page(data.secret);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_LINK_ASK)
  linkAsk(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_LINK_ASK>,
  ) {
    return this.links.ask(data.secret, {
      conversationId: data.conversationId,
      message: data.message,
    });
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_DEMO_LINK_INTEREST)
  linkInterest(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_DEMO_LINK_INTEREST>,
  ) {
    return this.links.interest(data.dto);
  }
}
