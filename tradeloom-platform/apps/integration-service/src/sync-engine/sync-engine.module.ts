import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { SyncResourcesModule } from '../sync-resources/sync-resources.module';
import { MappingsModule } from '../mappings/mappings.module';
import { LogsModule } from '../logs/logs.module';
import { CollectionRulesModule } from '../collection-rules/collection-rules.module';
import { SourceDataModule } from '../source-data/source-data.module';
import { DependentSyncModule } from '../dependent-sync/dependent-sync.module';
import { SyncEngineController } from './sync-engine.controller';
import { QueueMonitorController } from './queue-monitor.controller';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { RelationshipBuilderService } from './relationship-builder.service';
import { RelationshipRetryService } from './relationship-retry.service';
import { TwoStageSyncOrchestratorService } from '../sync-orchestrator/two-stage-sync-orchestrator.service';
import { Stage2QueueService } from '../sync-orchestrator/stage2-queue.service';
import { SyncEngineService } from './sync-engine.service';
import { SyncProcessorService } from './sync-processor.service';
import { QueueMonitorService } from './queue-monitor.service';

/**
 * The sync pipeline: BullMQ processor, two-stage orchestrator, relationship builder,
 * field-mapping filter, sync engine and queue monitor. Kept in one module because the
 * orchestrator needs the relationship builder and the processor needs the orchestrator.
 */
@Module({
  imports: [
    ProvidersModule,
    SyncResourcesModule,
    MappingsModule,
    LogsModule,
    CollectionRulesModule,
    SourceDataModule,
    DependentSyncModule,
  ],
  controllers: [SyncEngineController, QueueMonitorController],
  providers: [
    FieldMappingFilterService,
    RelationshipBuilderService,
    RelationshipRetryService,
    TwoStageSyncOrchestratorService,
    Stage2QueueService,
    SyncEngineService,
    SyncProcessorService,
    QueueMonitorService,
  ],
  exports: [TwoStageSyncOrchestratorService, RelationshipRetryService],
})
export class SyncEngineModule {}
