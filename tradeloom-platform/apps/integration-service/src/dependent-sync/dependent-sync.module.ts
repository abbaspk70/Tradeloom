import { Module } from '@nestjs/common';
import { DependentSyncService } from './dependent-sync.service';

@Module({
  providers: [DependentSyncService],
  exports: [DependentSyncService],
})
export class DependentSyncModule {}
