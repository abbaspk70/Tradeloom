import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { ChatWidgetConfigResponse, MessagePayload } from '@app/shared';
import { ChatKeyService } from './chat-key.service';
import { ChatQuestionService } from './knowledge/chat-question.service';
import { ChatSimpleServices } from './knowledge/chat-simple-services';
import { ChatWebPages } from './knowledge/chat-web-pages';
import { ChatPriceLists } from './knowledge/chat-price-lists';
import { ChatSettingsService } from './chat-settings.service';
import { ChatIndexService } from './knowledge/chat-index.service';
import { ChatIndexWorker } from './knowledge/chat-index.worker';
import { ChatReplyService } from './answers/chat-reply.service';
import { ChatLeadService } from './leads/chat-lead.service';
import { ChatConversationService } from './conversations/chat-conversation.service';
import { ChatStatisticsService } from './usage/chat-statistics.service';
import { WidgetAccessService } from './widget/widget-access.service';
import { ChatFeedbackService } from './widget/chat-feedback.service';
import { widgetConfig } from './widget/widget-config';

// The shop's chat settings, keys, knowledge copy, leads and conversations (feature `chat`, roles at the gateway)
@Controller()
export class ChatController {
  constructor(
    private readonly settings: ChatSettingsService,
    private readonly keys: ChatKeyService,
    private readonly knowledge: ChatIndexService,
    private readonly indexWorker: ChatIndexWorker,
    private readonly replies: ChatReplyService,
    private readonly widgetAccess: WidgetAccessService,
    private readonly leads: ChatLeadService,
    private readonly questions: ChatQuestionService,
    private readonly simpleServices: ChatSimpleServices,
    private readonly webPages: ChatWebPages,
    private readonly priceLists: ChatPriceLists,
    private readonly conversations: ChatConversationService,
    private readonly statistics: ChatStatisticsService,
    private readonly feedback: ChatFeedbackService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.CHAT_STATISTICS)
  getStatistics(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_STATISTICS>,
  ) {
    return this.statistics.statistics(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_CONVERSATION_LIST)
  listConversations(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_CONVERSATION_LIST>,
  ) {
    return this.conversations.list(data.tenantId, data.query);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_CONVERSATION_GET)
  getConversation(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_CONVERSATION_GET>,
  ) {
    return this.conversations.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_CONVERSATION_DELETE)
  deleteConversation(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_CONVERSATION_DELETE>,
  ) {
    return this.conversations.delete(data.tenantId, data.id, data.userId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_UNANSWERED)
  unanswered(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_UNANSWERED>,
  ) {
    return this.conversations.unanswered(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_SETTINGS_GET)
  getSettings(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SETTINGS_GET>,
  ) {
    return this.settings.get(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_SETTINGS_SAVE)
  saveSettings(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SETTINGS_SAVE>,
  ) {
    return this.settings.save(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_LOOK_SAVE)
  saveLook(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_LOOK_SAVE>,
  ) {
    return this.settings.saveLook(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_QUESTION_LIST)
  listQuestions(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_QUESTION_LIST>,
  ) {
    return this.questions.list(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_QUESTION_CREATE)
  createQuestion(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_QUESTION_CREATE>,
  ) {
    return this.questions.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_QUESTION_UPDATE)
  updateQuestion(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_QUESTION_UPDATE>,
  ) {
    return this.questions.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_QUESTION_DELETE)
  deleteQuestion(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_QUESTION_DELETE>,
  ) {
    return this.questions.delete(data.tenantId, data.id);
  }

  // A chat-only shop's own services with prices
  @MessagePattern(MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_LIST)
  listSimpleServices(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_LIST>,
  ) {
    return this.simpleServices.list(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_CREATE)
  createSimpleService(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_CREATE>,
  ) {
    return this.simpleServices.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_UPDATE)
  updateSimpleService(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_UPDATE>,
  ) {
    return this.simpleServices.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_IMPORT)
  importSimpleServices(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_IMPORT>,
  ) {
    return this.simpleServices.import(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_DELETE)
  deleteSimpleService(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_DELETE>,
  ) {
    return this.simpleServices.delete(data.tenantId, data.id);
  }

  // The shop's price list from a link (docs/design/chatbot.md L6)
  @MessagePattern(MESSAGE_PATTERNS.CHAT_PRICE_LIST_GET)
  getPriceList(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_PRICE_LIST_GET>,
  ) {
    return this.priceLists.get(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_PRICE_LIST_SAVE)
  savePriceList(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_PRICE_LIST_SAVE>,
  ) {
    return this.priceLists.save(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_PRICE_LIST_READ)
  readPriceList(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_PRICE_LIST_READ>,
  ) {
    return this.priceLists.readNow(data.tenantId, data.dto);
  }

  // Pages of the shop's own website
  @MessagePattern(MESSAGE_PATTERNS.CHAT_WEB_PAGE_LIST)
  listWebPages(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WEB_PAGE_LIST>,
  ) {
    return this.webPages.list(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_WEB_PAGE_ADD)
  addWebPages(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WEB_PAGE_ADD>,
  ) {
    return this.webPages.add(data.tenantId, data.dto.urls);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_WEB_PAGE_ADD_SITEMAP)
  addSitemap(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WEB_PAGE_ADD_SITEMAP>,
  ) {
    return this.webPages.addSitemap(data.tenantId, data.dto.url);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_WEB_PAGE_UPDATE)
  updateWebPage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WEB_PAGE_UPDATE>,
  ) {
    return this.webPages.update(data.tenantId, data.id, data.dto.included);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_WEB_PAGE_READ)
  readWebPage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WEB_PAGE_READ>,
  ) {
    return this.webPages.readAgain(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_WEB_PAGE_DELETE)
  deleteWebPage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WEB_PAGE_DELETE>,
  ) {
    return this.webPages.delete(data.tenantId, data.id);
  }

  // The shop's leads (Staff and Admins, at the gateway)
  @MessagePattern(MESSAGE_PATTERNS.CHAT_LEAD_LIST)
  listLeads(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_LEAD_LIST>,
  ) {
    return this.leads.list(data.tenantId, data.query);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_LEAD_GET)
  getLead(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_LEAD_GET>,
  ) {
    return this.leads.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_LEAD_UPDATE)
  updateLead(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_LEAD_UPDATE>,
  ) {
    return this.leads.update(data.tenantId, data.id, data.userId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_LEAD_BOOK)
  bookLead(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_LEAD_BOOK>,
  ) {
    return this.leads.book(data.tenantId, data.id, data.userId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KEY_LIST)
  listKeys(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KEY_LIST>,
  ) {
    return this.keys.list(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KEY_CREATE)
  createKey(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KEY_CREATE>,
  ) {
    return this.keys.create(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KEY_REVOKE)
  revokeKey(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KEY_REVOKE>,
  ) {
    return this.keys.revoke(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KNOWLEDGE_SUMMARY)
  knowledgeSummary(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KNOWLEDGE_SUMMARY>,
  ) {
    return this.knowledge.summary(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_KNOWLEDGE_REBUILD)
  rebuildKnowledge(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_KNOWLEDGE_REBUILD>,
  ) {
    return this.indexWorker.requestRebuild(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_REPLY)
  reply(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_REPLY>,
  ) {
    return this.replies.reply(data.tenantId, data);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_USAGE)
  usage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_USAGE>,
  ) {
    return this.replies.usage(data.tenantId);
  }

  // The widget's public routes: the key and Origin decide the shop (WidgetAccessService)
  @MessagePattern(MESSAGE_PATTERNS.CHAT_WIDGET_CONFIG)
  async widgetConfig(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WIDGET_CONFIG>,
  ): Promise<ChatWidgetConfigResponse> {
    const shop = await this.widgetAccess.resolve(data.key, data.origin);
    const locations = await this.leads.formLocations(shop.tenantId);
    return widgetConfig(shop.settings, shop.contactOnly, locations);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_WIDGET_MESSAGE)
  async widgetMessage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WIDGET_MESSAGE>,
  ) {
    const { tenantId, contactOnly } = await this.widgetAccess.resolve(
      data.key,
      data.origin,
    );
    if (contactOnly) {
      return this.replies.takeOnly(tenantId, {
        conversationId: data.conversationId,
        message: data.message,
      });
    }
    return this.replies.reply(tenantId, {
      channel: 'widget',
      conversationId: data.conversationId,
      message: data.message,
    });
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_WIDGET_LEAD)
  async widgetLead(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WIDGET_LEAD>,
  ) {
    const shop = await this.widgetAccess.resolve(data.key, data.origin);
    return this.leads.create(shop, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CHAT_WIDGET_FEEDBACK)
  async widgetFeedback(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CHAT_WIDGET_FEEDBACK>,
  ) {
    const { tenantId } = await this.widgetAccess.resolve(data.key, data.origin);
    return this.feedback.give(tenantId, data.dto);
  }
}
