import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { SyncJobService } from './sync-job.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class SyncJobController {
  constructor(private readonly syncJobService: SyncJobService) {}

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_CREATE)
  create(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_JOB_CREATE>,
  ) {
    return this.syncJobService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_FIND_ALL)
  findAll(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_JOB_FIND_ALL>,
  ) {
    return this.syncJobService.findAll(
      data.tenantId,
      data.provider,
      data.status,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_FIND_ONE)
  findOne(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_JOB_FIND_ONE>,
  ) {
    return this.syncJobService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_FIND_PENDING)
  findPending(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_JOB_FIND_PENDING>,
  ) {
    return this.syncJobService.findPending(data.tenantId, data.provider);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_UPDATE)
  update(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_JOB_UPDATE>,
  ) {
    return this.syncJobService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_DELETE)
  remove(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_JOB_DELETE>,
  ) {
    return this.syncJobService.remove(data.tenantId, data.id);
  }
}
