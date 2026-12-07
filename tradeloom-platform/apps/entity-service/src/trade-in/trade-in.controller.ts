import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { TradeInService } from './trade-in.service';
import { TradeInPriceService } from './trade-in-price.service';
import { TradeInPageService } from './trade-in-page.service';

@Controller()
export class TradeInController {
  constructor(
    private readonly tradeIn: TradeInService,
    private readonly prices: TradeInPriceService,
    private readonly pages: TradeInPageService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_PAGE_TEMPLATES_GET)
  getPageTemplates(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_PAGE_TEMPLATES_GET>,
  ) {
    return this.pages.getTemplates(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_PAGE_TEMPLATES_SAVE)
  savePageTemplates(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_PAGE_TEMPLATES_SAVE>,
  ) {
    return this.pages.saveTemplates(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_PAGE_GET)
  getPage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_PAGE_GET>,
  ) {
    return this.pages.getPage(data.tenantId, data.entityId);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_PAGE_SAVE)
  savePage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_PAGE_SAVE>,
  ) {
    return this.pages.savePage(data.tenantId, data.entityId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_SETTINGS_GET)
  getSettings(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_SETTINGS_GET>,
  ) {
    return this.tradeIn.getSettings(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_SETTINGS_SAVE)
  saveSettings(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_SETTINGS_SAVE>,
  ) {
    return this.tradeIn.saveSettings(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_QUESTION_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_QUESTION_FIND_ALL>,
  ) {
    return this.tradeIn.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_QUESTION_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_QUESTION_CREATE>,
  ) {
    return this.tradeIn.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_QUESTION_UPDATE)
  update(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_QUESTION_UPDATE>,
  ) {
    return this.tradeIn.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_QUESTION_REORDER)
  reorder(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_QUESTION_REORDER>,
  ) {
    return this.tradeIn.reorder(data.tenantId, data.ids);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_QUESTION_DELETE)
  delete(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_QUESTION_DELETE>,
  ) {
    return this.tradeIn.delete(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_PRICE_FIND)
  findPrices(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_PRICE_FIND>,
  ) {
    return this.prices.find(data.tenantId, data.query);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_PRICE_SAVE)
  savePrices(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_PRICE_SAVE>,
  ) {
    return this.prices.save(data.tenantId, data.entityId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_PRICE_IMPORT)
  importPrices(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_PRICE_IMPORT>,
  ) {
    return this.prices.import(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_DEVICE)
  device(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_DEVICE>,
  ) {
    return this.tradeIn.device(data.tenantId, data.entityId);
  }
}
