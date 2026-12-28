import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ShopRetentionService } from './shop-retention.service';

@Controller()
export class ShopRetentionController {
  constructor(private readonly retention: ShopRetentionService) {}

  @MessagePattern(MESSAGE_PATTERNS.RETENTION_SETTINGS_GET)
  get() {
    return this.retention.get();
  }

  @MessagePattern(MESSAGE_PATTERNS.RETENTION_SETTINGS_SAVE)
  save(
    @Payload()
    dto: MessagePayload<typeof MESSAGE_PATTERNS.RETENTION_SETTINGS_SAVE>,
  ) {
    return this.retention.save(dto);
  }
}
