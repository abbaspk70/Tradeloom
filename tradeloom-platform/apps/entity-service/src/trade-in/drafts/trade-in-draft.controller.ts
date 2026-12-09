import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { TradeInDraftService } from './trade-in-draft.service';

@Controller()
export class TradeInDraftController {
  constructor(private readonly tradeInDrafts: TradeInDraftService) {}

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_DRAFTS_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_DRAFTS_CREATE>,
  ) {
    return this.tradeInDrafts.create(
      data.tenantId,
      { userId: data.userId, apiTokenId: data.apiTokenId },
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_FIND_ALL>,
  ) {
    const { tenantId, ...query } = data;
    return this.tradeInDrafts.findPage(tenantId, query);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_FIND_ONE>,
  ) {
    return this.tradeInDrafts.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_APPROVE)
  approve(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_APPROVE>,
  ) {
    return this.tradeInDrafts.approve(
      data.tenantId,
      data.id,
      data.userId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_REJECT)
  reject(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_REJECT>,
  ) {
    return this.tradeInDrafts.reject(data.tenantId, data.id, data.userId);
  }
}
