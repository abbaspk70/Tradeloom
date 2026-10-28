import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule, EventBusService, HealthController } from '@app/shared';
import { ExternalConnectionController } from './connections/external-connection.controller';
import { ExternalConnectionService } from './connections/external-connection.service';
import { SyncResourceController } from './sync-resources/sync-resource.controller';
import { SyncResourceService } from './sync-resources/sync-resource.service';
import { SyncJobController } from './sync-jobs/sync-job.controller';
import { SyncJobService } from './sync-jobs/sync-job.service';
import { MappingSetController } from './mappings/mapping-set.controller';
import { MappingSetService } from './mappings/mapping-set.service';
import { FieldMappingController } from './mappings/field-mapping.controller';
import { FieldMappingService } from './mappings/field-mapping.service';
import { IntegrationLogController } from './logs/integration-log.controller';
import { IntegrationLogService } from './logs/integration-log.service';
import { ProviderMetadataController } from './providers/provider-metadata.controller';
import { ProviderRegistry } from './providers/provider.registry';
import { ShopifyApiService } from './providers/shopify/shopify-api.service';
import { MappingService } from './mappings/mapping.service';
import { SyncEngineService } from './sync-engine/sync-engine.service';
import { SyncEngineController } from './sync-engine/sync-engine.controller';
import { SyncProcessorService } from './sync-engine/sync-processor.service';
import { QueueMonitorService } from './sync-engine/queue-monitor.service';
import { QueueMonitorController } from './sync-engine/queue-monitor.controller';
import { SyncTargetConfigController } from './mappings/sync-target-config.controller';
import { SyncTargetConfigService } from './mappings/sync-target-config.service';
import { ManualSyncController } from './manual-sync/manual-sync.controller';
import { ManualSyncService } from './manual-sync/manual-sync.service';
import { ManualUnsyncController } from './manual-sync/manual-unsync.controller';
import { ManualUnsyncService } from './manual-sync/manual-unsync.service';
import { CollectionRuleSetTemplateController } from './collection-rules/collection-rule-set-template.controller';
import { CollectionRuleSetTemplateService } from './collection-rules/collection-rule-set-template.service';
import { CollectionRuleOverrideController } from './collection-rules/collection-rule-override.controller';
import { CollectionRuleOverrideService } from './collection-rules/collection-rule-override.service';
import { CollectionRuleResolverService } from './collection-rules/collection-rule-resolver.service';
import { FieldMappingFilterService } from './sync-engine/field-mapping-filter.service';
import { RelationshipBuilderService } from './sync-engine/relationship-builder.service';
import { TwoStageSyncOrchestratorService } from './sync-orchestrator/two-stage-sync-orchestrator.service';
import { ShopifyService } from './shopify/shopify.service';
import { ShopifyController } from './shopify/shopify.controller';
import { MenuSyncService } from './shopify/menu-sync.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
  ],
  controllers: [
    HealthController,
    ExternalConnectionController,
    SyncResourceController,
    SyncJobController,
    MappingSetController,
    FieldMappingController,
    IntegrationLogController,
    ProviderMetadataController,
    SyncEngineController,
    QueueMonitorController,
    SyncTargetConfigController,
    ManualSyncController,
    ManualUnsyncController,
    CollectionRuleSetTemplateController,
    CollectionRuleOverrideController,
    ShopifyController,
  ],
  providers: [
    ExternalConnectionService,
    SyncResourceService,
    SyncJobService,
    MappingSetService,
    FieldMappingService,
    IntegrationLogService,
    ProviderRegistry,
    ShopifyApiService,
    MappingService,
    SyncEngineService,
    SyncProcessorService,
    QueueMonitorService,
    SyncTargetConfigService,
    ManualSyncService,
    ManualUnsyncService,
    CollectionRuleSetTemplateService,
    CollectionRuleOverrideService,
    CollectionRuleResolverService,
    EventBusService,
    // Two-stage sync services
    FieldMappingFilterService,
    RelationshipBuilderService,
    TwoStageSyncOrchestratorService,
    // Shopify-specific services
    ShopifyService,
    MenuSyncService,
  ],
  exports: [
    ProviderRegistry,
    ShopifyApiService,
    MappingService,
    SyncEngineService,
    QueueMonitorService,
    SyncTargetConfigService,
    ManualSyncService,
    ManualUnsyncService,
    CollectionRuleSetTemplateService,
    CollectionRuleOverrideService,
  ],
})
export class IntegrationModule {}
