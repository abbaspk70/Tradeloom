import { Module } from '@nestjs/common';
import { SyncEngineModule } from '../sync-engine/sync-engine.module';
import { ProvidersModule } from '../providers/providers.module';
import { LogsModule } from '../logs/logs.module';
import { SourceDataModule } from '../source-data/source-data.module';
import { ManualSyncController } from './manual-sync.controller';
import { ManualUnsyncController } from './manual-unsync.controller';
import { ManualSyncService } from './manual-sync.service';
import { ManualUnsyncService } from './manual-unsync.service';

/**
 * Manual single/bulk sync and unsync triggered from the UI.
 */
@Module({
  imports: [SyncEngineModule, ProvidersModule, LogsModule, SourceDataModule],
  controllers: [ManualSyncController, ManualUnsyncController],
  providers: [ManualSyncService, ManualUnsyncService],
})
export class ManualSyncModule {}
