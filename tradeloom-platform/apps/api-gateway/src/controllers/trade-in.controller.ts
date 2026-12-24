import {
  Controller,
  Delete,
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
  BulkImportTradeInPricesSchema,
  CreateTradeInQuestionSchema,
  MESSAGE_PATTERNS,
  ReorderTradeInQuestionsSchema,
  SERVICES,
  SaveTradeInPricesSchema,
  SaveTradeInPageTemplatesSchema,
  SaveTradeInPageTextSchema,
  SaveTradeInSettingsSchema,
  TradeInPriceQuerySchema,
  TradeInRequestQuerySchema,
  UpdateTradeInQuestionSchema,
  UpdateTradeInRequestSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  BulkImportTradeInPricesDto,
  CreateTradeInQuestionDto,
  ReorderTradeInQuestionsDto,
  SaveTradeInPricesDto,
  SaveTradeInPageTemplatesDto,
  SaveTradeInPageTextDto,
  SaveTradeInSettingsDto,
  TradeInPriceQuery,
  TradeInRequestQuery,
  UpdateTradeInQuestionDto,
  UpdateTradeInRequestDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Trade-in: base prices, questions and the offer per device (docs/design/trade-in.md)
@RequiresFeature('trade_in')
@Controller('trade-in')
export class TradeInController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  @Get('settings')
  async getSettings(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_SETTINGS_GET,
      { tenantId: user.tenantId },
    );
  }

  @Put('settings')
  async saveSettings(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SaveTradeInSettingsSchema) dto: SaveTradeInSettingsDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_SETTINGS_SAVE,
      { tenantId: user.tenantId, dto },
    );
  }

  @Get('questions')
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_QUESTION_FIND_ALL,
      { tenantId: user.tenantId },
    );
  }

  @Post('questions')
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateTradeInQuestionSchema) dto: CreateTradeInQuestionDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_QUESTION_CREATE,
      { tenantId: user.tenantId, dto },
    );
  }

  @Put('questions/reorder')
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderTradeInQuestionsSchema) dto: ReorderTradeInQuestionsDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_QUESTION_REORDER,
      { tenantId: user.tenantId, ids: dto.ids },
    );
  }

  @Put('questions/:id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateTradeInQuestionSchema) dto: UpdateTradeInQuestionDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_QUESTION_UPDATE,
      { tenantId: user.tenantId, id, dto },
    );
  }

  @Delete('questions/:id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_QUESTION_DELETE,
      { tenantId: user.tenantId, id },
    );
  }

  // The content agent reads prices before drafting new ones (tradein:draft)
  @ApiTokenScopes('content:read')
  @Get('prices')
  async findPrices(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(TradeInPriceQuerySchema) query: TradeInPriceQuery,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_PRICE_FIND,
      { tenantId: user.tenantId, query },
    );
  }

  @Post('prices/import')
  async importPrices(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(BulkImportTradeInPricesSchema) dto: BulkImportTradeInPricesDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_PRICE_IMPORT,
      { tenantId: user.tenantId, dto },
    );
  }

  // The entity's whole list of prices: sizes left out lose theirs
  @Put('prices/:entityId')
  async savePrices(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
    @ZodBody(SaveTradeInPricesSchema) dto: SaveTradeInPricesDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_PRICE_SAVE,
      { tenantId: user.tenantId, entityId, dto },
    );
  }

  // One device as its picker sees it: prices and questions with its percentages
  @Get('devices/:entityId')
  async device(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.TRADE_IN_DEVICE, {
      tenantId: user.tenantId,
      entityId,
    });
  }

  // Pages (docs/design/trade-in.md step 5): templates and the shared FAQ. The content
  // agent reads them and a device's page before drafting texts (tradein:draft)
  @ApiTokenScopes('content:read')
  @Get('page-templates')
  async getPageTemplates(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_PAGE_TEMPLATES_GET,
      { tenantId: user.tenantId },
    );
  }

  @Put('page-templates')
  async savePageTemplates(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SaveTradeInPageTemplatesSchema) dto: SaveTradeInPageTemplatesDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_PAGE_TEMPLATES_SAVE,
      { tenantId: user.tenantId, dto },
    );
  }

  // A device's own page texts and its page as the store gets it
  @ApiTokenScopes('content:read')
  @Get('pages/:entityId')
  async getPage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.TRADE_IN_PAGE_GET, {
      tenantId: user.tenantId,
      entityId,
    });
  }

  @Put('pages/:entityId')
  async savePage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
    @ZodBody(SaveTradeInPageTextSchema) dto: SaveTradeInPageTextDto,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.TRADE_IN_PAGE_SAVE, {
      tenantId: user.tenantId,
      entityId,
      dto,
    });
  }

  // Requests: the store's sale baskets (docs/design/trade-in.md step 4)
  @Get('requests')
  async findRequests(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(TradeInRequestQuerySchema) query: TradeInRequestQuery,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_REQUEST_FIND_ALL,
      { tenantId: user.tenantId, query },
    );
  }

  @Get('requests/:id')
  async findRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_REQUEST_FIND_ONE,
      { tenantId: user.tenantId, id },
    );
  }

  @Put('requests/:id')
  async updateRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateTradeInRequestSchema) dto: UpdateTradeInRequestDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_REQUEST_UPDATE,
      { tenantId: user.tenantId, id, dto },
    );
  }

  @Delete('requests/:id')
  async deleteRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.TRADE_IN_REQUEST_DELETE,
      { tenantId: user.tenantId, id },
    );
  }
}
