import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { SyncResourcesModule } from '../sync-resources/sync-resources.module';
import { LogsModule } from '../logs/logs.module';
import { CollectionRulesModule } from '../collection-rules/collection-rules.module';
import { SourceDataModule } from '../source-data/source-data.module';
import { DependentSyncModule } from '../dependent-sync/dependent-sync.module';
import { QueueMonitorController } from './queue-monitor.controller';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { RelationshipBuilderService } from './relationship-builder.service';
import { RelationshipRetryService } from './relationship-retry.service';
import { TwoStageSyncOrchestratorService } from './orchestrator/two-stage-sync-orchestrator.service';
import { Stage2QueueService } from './orchestrator/stage2-queue.service';
import { SyncProcessorService } from './sync-processor.service';
import { MappingSyncService } from './mapping-sync.service';
import { SyncDeleteService } from './sync-delete.service';
import { DeletedPageRedirectService } from './deleted-page-redirect.service';
import { SyncFollowUpService } from './sync-follow-up.service';
import { QueueMonitorService } from './queue-monitor.service';

/**
 * The sync pipeline: BullMQ processor, two-stage orchestrator, relationship builder,
 * field-mapping filter and queue monitor. Kept in one module because the
 * orchestrator needs the relationship builder and the processor needs the orchestrator.
 */
@Module({
  imports: [
    ProvidersModule,
    SyncResourcesModule,
    LogsModule,
    CollectionRulesModule,
    SourceDataModule,
    DependentSyncModule,
  ],
  controllers: [QueueMonitorController],
  providers: [
    FieldMappingFilterService,
    RelationshipBuilderService,
    RelationshipRetryService,
    TwoStageSyncOrchestratorService,
    Stage2QueueService,
    SyncProcessorService,
    MappingSyncService,
    SyncDeleteService,
    DeletedPageRedirectService,
    SyncFollowUpService,
    QueueMonitorService,
  ],
  exports: [TwoStageSyncOrchestratorService, RelationshipRetryService],
})
export class SyncEngineModule {}
