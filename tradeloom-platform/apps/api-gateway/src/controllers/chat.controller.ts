import {
  Controller,
  Delete,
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
  ChatConversationQuerySchema,
  ChatTryMessageSchema,
  SaveChatQuestionSchema,
  SaveChatSimpleServiceSchema,
  ImportChatSimpleServicesSchema,
  SaveChatPriceListSchema,
  ReadChatPriceListSchema,
  SaveChatSettingsSchema,
  ChatLookSchema,
  AddChatWebPagesSchema,
  AddChatSitemapSchema,
  UpdateChatWebPageSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  ChatConversationQuery,
  ChatTryMessageDto,
  SaveChatQuestionDto,
  SaveChatSimpleServiceDto,
  ImportChatSimpleServicesDto,
  SaveChatPriceListDto,
  ReadChatPriceListDto,
  SaveChatSettingsDto,
  ChatLookDto,
  AddChatWebPagesDto,
  AddChatSitemapDto,
  UpdateChatWebPageDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

/**
 * The shop's chatbot: settings, public keys, the knowledge copy, the website's conversations and
 * the questions it could not answer (chat-service, docs/design/chatbot.md).
 * Admins of shops whose plan has `chat`. API tokens only on the four reads the content
 * agent drafts from (questions, services, web pages, unanswered questions; content:read); its drafts
 * are /chat-drafts.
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

  // The widget's look (Chat → Look): its own save, so the two tabs never overwrite each other
  @Put('settings/look')
  async saveLook(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ChatLookSchema) dto: ChatLookDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_LOOK_SAVE, {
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

  // The shop's own questions and answers: each one a fact the bot answers from
  @ApiTokenScopes('content:read')
  @Get('questions')
  async listQuestions(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_QUESTION_LIST, {
      tenantId: user.tenantId,
    });
  }

  @Post('questions')
  async createQuestion(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SaveChatQuestionSchema) dto: SaveChatQuestionDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_QUESTION_CREATE, {
      tenantId: user.tenantId,
      dto,
    });
  }

  @Put('questions/:id')
  async updateQuestion(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ZodBody(SaveChatQuestionSchema) dto: SaveChatQuestionDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_QUESTION_UPDATE, {
      tenantId: user.tenantId,
      id,
      dto,
    });
  }

  // A chat-only shop's own services with prices: each one a fact while the plan has no `catalog`
  @ApiTokenScopes('content:read')
  @Get('services')
  async listSimpleServices(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_LIST,
      { tenantId: user.tenantId },
    );
  }

  @Post('services')
  async createSimpleService(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SaveChatSimpleServiceSchema) dto: SaveChatSimpleServiceDto,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_CREATE,
      { tenantId: user.tenantId, dto },
    );
  }

  // A CSV file's services (onboarding.md OB3): by name, added or updated, never removed; dryRun first
  @Post('services/import')
  @HttpCode(HttpStatus.OK)
  async importSimpleServices(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ImportChatSimpleServicesSchema) dto: ImportChatSimpleServicesDto,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_IMPORT,
      { tenantId: user.tenantId, dto },
    );
  }

  @Put('services/:id')
  async updateSimpleService(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ZodBody(SaveChatSimpleServiceSchema) dto: SaveChatSimpleServiceDto,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_UPDATE,
      { tenantId: user.tenantId, id, dto },
    );
  }

  @Delete('services/:id')
  async deleteSimpleService(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_DELETE,
      { tenantId: user.tenantId, id },
    );
  }

  // The price list from a link (chatbot.md L6): a CSV file read every night as the list of services
  @Get('price-list')
  async getPriceList(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_PRICE_LIST_GET, {
      tenantId: user.tenantId,
    });
  }

  @Put('price-list')
  async savePriceList(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SaveChatPriceListSchema) dto: SaveChatPriceListDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_PRICE_LIST_SAVE, {
      tenantId: user.tenantId,
      dto,
    });
  }

  // Queues a read (applyRemovals: a held one applied); the screen follows its status
  @Post('price-list/read')
  @HttpCode(HttpStatus.OK)
  async readPriceList(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReadChatPriceListSchema) dto: ReadChatPriceListDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_PRICE_LIST_READ, {
      tenantId: user.tenantId,
      dto,
    });
  }

  // Pages of the shop's own website the bot reads (on its website addresses only); the
  // content agent reads the list to draft pages (design 2f)
  @Get('pages')
  @ApiTokenScopes('content:read')
  async listWebPages(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WEB_PAGE_LIST, {
      tenantId: user.tenantId,
    });
  }

  @Post('pages')
  async addWebPages(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(AddChatWebPagesSchema) dto: AddChatWebPagesDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WEB_PAGE_ADD, {
      tenantId: user.tenantId,
      dto,
    });
  }

  // Reads the sitemap while the request waits (a few seconds), then adds its pages
  @Post('pages/sitemap')
  async addSitemap(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(AddChatSitemapSchema) dto: AddChatSitemapDto,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_WEB_PAGE_ADD_SITEMAP,
      { tenantId: user.tenantId, dto },
    );
  }

  @Put('pages/:id')
  async updateWebPage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @ZodBody(UpdateChatWebPageSchema) dto: UpdateChatWebPageDto,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WEB_PAGE_UPDATE, {
      tenantId: user.tenantId,
      id,
      dto,
    });
  }

  @Post('pages/:id/read')
  @HttpCode(HttpStatus.ACCEPTED)
  async readWebPage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WEB_PAGE_READ, {
      tenantId: user.tenantId,
      id,
    });
  }

  @Delete('pages/:id')
  async deleteWebPage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_WEB_PAGE_DELETE, {
      tenantId: user.tenantId,
      id,
    });
  }

  @Delete('questions/:id')
  async deleteQuestion(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_QUESTION_DELETE, {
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

  @Get('conversations')
  async listConversations(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(ChatConversationQuerySchema) query: ChatConversationQuery,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_CONVERSATION_LIST,
      { tenantId: user.tenantId, query },
    );
  }

  @Get('conversations/:id')
  async getConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_CONVERSATION_GET,
      {
        tenantId: user.tenantId,
        id,
      },
    );
  }

  // A visitor's privacy request: the conversation with its messages and contact form
  @Delete('conversations/:id')
  async deleteConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return sendMessage(
      this.chatClient,
      MESSAGE_PATTERNS.CHAT_CONVERSATION_DELETE,
      { tenantId: user.tenantId, id, userId: user.userId },
    );
  }

  @ApiTokenScopes('content:read')
  @Get('unanswered')
  async unanswered(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_UNANSWERED, {
      tenantId: user.tenantId,
    });
  }

  // The Usage tab: the last months' answered messages and the website's numbers
  @Get('statistics')
  async statistics(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.chatClient, MESSAGE_PATTERNS.CHAT_STATISTICS, {
      tenantId: user.tenantId,
    });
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
