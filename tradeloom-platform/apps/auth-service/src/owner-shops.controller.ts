import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { OwnerShopsService } from './owner-shops.service';

// The owner area's Shops screen (OwnerShopsService); super admins only, at the gateway
@Controller()
export class OwnerShopsController {
  constructor(private readonly shops: OwnerShopsService) {}

  @MessagePattern(MESSAGE_PATTERNS.OWNER_SHOP_LIST)
  list(
    @Payload() query: MessagePayload<typeof MESSAGE_PATTERNS.OWNER_SHOP_LIST>,
  ) {
    return this.shops.list(query);
  }
}
