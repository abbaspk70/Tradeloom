import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { DemoService } from './demo.service';

// Demo shops (DemoService); super admins only, at the gateway
@Controller()
export class DemoController {
  constructor(private readonly demos: DemoService) {}

  @MessagePattern(MESSAGE_PATTERNS.DEMO_LIST)
  list() {
    return this.demos.list();
  }

  @MessagePattern(MESSAGE_PATTERNS.DEMO_CREATE)
  create(@Payload() dto: MessagePayload<typeof MESSAGE_PATTERNS.DEMO_CREATE>) {
    return this.demos.create(dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.DEMO_EXTEND)
  extend(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.DEMO_EXTEND>) {
    return this.demos.extend(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.DEMO_HAND_OVER)
  handOver(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.DEMO_HAND_OVER>,
  ) {
    return this.demos.handOver(data.tenantId, data.operatorId, data.dto);
  }
}
