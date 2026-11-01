import { Module } from '@nestjs/common';
import { DependentSyncService } from './dependent-sync.service';
import { LookupChangeWorker } from './lookup-change.worker';

@Module({
  providers: [DependentSyncService, LookupChangeWorker],
  exports: [DependentSyncService],
})
export class DependentSyncModule {}
