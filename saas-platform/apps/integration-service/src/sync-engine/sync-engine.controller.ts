import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { SyncEngineService } from './sync-engine.service';
import type { MessagePayload } from '@app/shared';

@Controller()
export class SyncEngineController {
  constructor(private readonly syncEngineService: SyncEngineService) {}

  @MessagePattern(MESSAGE_PATTERNS.SYNC_ENGINE_PROCESS_JOB)
  async processJob(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_ENGINE_PROCESS_JOB>,
  ) {
    return this.syncEngineService.processJob(data.jobId);
  }
}
