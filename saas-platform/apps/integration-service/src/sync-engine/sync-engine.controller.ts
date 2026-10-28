import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { SyncEngineService } from './sync-engine.service';

@Controller()
export class SyncEngineController {
  constructor(private readonly syncEngineService: SyncEngineService) {}

  @MessagePattern(MESSAGE_PATTERNS.SYNC_ENGINE_PROCESS_JOB)
  async processJob(@Payload() data: { jobId: string }) {
    return this.syncEngineService.processJob(data.jobId);
  }
}

