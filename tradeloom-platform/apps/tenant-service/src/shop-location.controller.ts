import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ShopLocationService } from './shop-location.service';

@Controller()
export class ShopLocationController {
  constructor(private readonly locations: ShopLocationService) {}

  @MessagePattern(MESSAGE_PATTERNS.SHOP_LOCATION_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOP_LOCATION_FIND_ALL>,
  ) {
    return this.locations.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.SHOP_LOCATION_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOP_LOCATION_FIND_ONE>,
  ) {
    return this.locations.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SHOP_LOCATION_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOP_LOCATION_CREATE>,
  ) {
    return this.locations.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SHOP_LOCATION_UPDATE)
  update(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOP_LOCATION_UPDATE>,
  ) {
    return this.locations.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SHOP_LOCATION_DELETE)
  delete(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOP_LOCATION_DELETE>,
  ) {
    return this.locations.delete(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SHOP_LOCATION_REORDER)
  reorder(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOP_LOCATION_REORDER>,
  ) {
    return this.locations.reorder(data.tenantId, data.ids);
  }
}
