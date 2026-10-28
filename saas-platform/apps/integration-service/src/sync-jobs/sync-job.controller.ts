import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { SyncJobService } from './sync-job.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { CreateSyncJobDto, UpdateSyncJobDto } from '@app/shared';

@Controller()
export class SyncJobController {
  constructor(private readonly syncJobService: SyncJobService) {}

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_CREATE)
  create(@Payload() data: { tenantId: string; dto: CreateSyncJobDto }) {
    return this.syncJobService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_FIND_ALL)
  findAll(
    @Payload() data: { tenantId: string; provider?: string; status?: string },
  ) {
    return this.syncJobService.findAll(
      data.tenantId,
      data.provider,
      data.status,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_FIND_ONE)
  findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.syncJobService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_FIND_PENDING)
  findPending(@Payload() data: { tenantId: string; provider?: string }) {
    return this.syncJobService.findPending(data.tenantId, data.provider);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_UPDATE)
  update(
    @Payload() data: { tenantId: string; id: string; dto: UpdateSyncJobDto },
  ) {
    return this.syncJobService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_JOB_DELETE)
  remove(@Payload() data: { tenantId: string; id: string }) {
    return this.syncJobService.remove(data.tenantId, data.id);
  }
}
