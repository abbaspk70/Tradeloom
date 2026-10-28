import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule, EventBusService } from '@app/shared';
import { ExternalConnectionController } from './external-connection.controller';
import { ExternalConnectionService } from './external-connection.service';
import { SyncResourceController } from './sync-resource.controller';
import { SyncResourceService } from './sync-resource.service';
import { SyncJobController } from './sync-job.controller';
import { SyncJobService } from './sync-job.service';
import { MappingSetController } from './mapping-set.controller';
import { MappingSetService } from './mapping-set.service';
import { FieldMappingController } from './field-mapping.controller';
import { FieldMappingService } from './field-mapping.service';
import { IntegrationLogController } from './integration-log.controller';
import { IntegrationLogService } from './integration-log.service';
import { ProviderMetadataController } from './providers/provider-metadata.controller';
import { ProviderRegistry } from './providers/provider.registry';
import { ShopifyApiService } from './providers/shopify/shopify-api.service';
import { MappingService } from './mapping/mapping.service';
import { SyncEngineService } from './sync-engine/sync-engine.service';
import { SyncEngineController } from './sync-engine/sync-engine.controller';
import { SyncProcessorService } from './sync-engine/sync-processor.service';
import { QueueMonitorService } from './sync-engine/queue-monitor.service';
import { QueueMonitorController } from './sync-engine/queue-monitor.controller';
import { SyncTargetConfigController } from './sync-target-config.controller';
import { SyncTargetConfigService } from './sync-target-config.service';
import { ManualSyncController } from './manual-sync.controller';
import { ManualSyncService } from './manual-sync.service';
import { ManualUnsyncController } from './manual-unsync.controller';
import { ManualUnsyncService } from './manual-unsync.service';
import { CollectionRuleSetTemplateController } from './collection-rule-set-template.controller';
import { CollectionRuleSetTemplateService } from './collection-rule-set-template.service';
import { CollectionRuleOverrideController } from './collection-rule-override.controller';
import { CollectionRuleOverrideService } from './collection-rule-override.service';
import { CollectionRuleResolverService } from './collection-rule-resolver.service';
import { FieldMappingFilterService } from './sync-engine/field-mapping-filter.service';
import { RelationshipBuilderService } from './sync-engine/relationship-builder.service';
import { TwoStageSyncOrchestratorService } from './sync-orchestrator/two-stage-sync-orchestrator.service';
import { ShopifyService } from './shopify.service';
import { ShopifyController } from './shopify.controller';
import { MenuSyncService } from './menu-sync.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
  ],
  controllers: [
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

