import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { DemoShopsService } from './demo-shops.service';

// Super admins only, at the gateway
@Controller()
export class DemoShopsController {
  constructor(private readonly demos: DemoShopsService) {}

  @MessagePattern(MESSAGE_PATTERNS.DEMO_DELETE)
  delete(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.DEMO_DELETE>) {
    return this.demos.delete(data.tenantId);
  }
}
