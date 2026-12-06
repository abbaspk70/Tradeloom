import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { TradeInRequestService } from './trade-in-request.service';

@Controller()
export class TradeInRequestController {
  constructor(private readonly requests: TradeInRequestService) {}

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_REQUEST_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_REQUEST_CREATE>,
  ) {
    return this.requests.create(
      data.tenantId,
      data.shopifyCustomerId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_REQUEST_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_REQUEST_FIND_ALL>,
  ) {
    return this.requests.findAll(data.tenantId, data.query);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_REQUEST_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_REQUEST_FIND_ONE>,
  ) {
    return this.requests.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_REQUEST_UPDATE)
  update(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_REQUEST_UPDATE>,
  ) {
    return this.requests.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TRADE_IN_REQUEST_DELETE)
  delete(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TRADE_IN_REQUEST_DELETE>,
  ) {
    return this.requests.delete(data.tenantId, data.id);
  }
}
