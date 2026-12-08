import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { EmailLogService } from './email-log.service';
import { EmailWorkerService } from './email-worker.service';

@Controller()
export class EmailController {
  constructor(
    private readonly log: EmailLogService,
    private readonly worker: EmailWorkerService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.EMAIL_LIST_FOR)
  listFor(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.EMAIL_LIST_FOR>,
  ) {
    return this.log.list(data.tenantId, data.resourceType, data.resourceId);
  }

  @MessagePattern(MESSAGE_PATTERNS.EMAIL_RETRY)
  retry(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.EMAIL_RETRY>) {
    return this.worker.retry(data.tenantId, data.id);
  }
}
