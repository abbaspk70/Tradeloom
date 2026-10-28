import { Module } from '@nestjs/common';
import { SyncJobController } from './sync-job.controller';
import { SyncJobService } from './sync-job.service';

/**
 * Sync job records.
 */
@Module({
  controllers: [SyncJobController],
  providers: [SyncJobService],
})
export class SyncJobsModule {}
