import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventBusModule, HealthController, PrismaModule } from '@app/shared';
import { AppProxyModule } from './app-proxy/app-proxy.module';
import { CollectionRulesModule } from './collection-rules/collection-rules.module';
import { ConnectionsModule } from './connections/connections.module';
import { LogsModule } from './logs/logs.module';
import { ManualSyncModule } from './manual-sync/manual-sync.module';
import { MappingsModule } from './mappings/mappings.module';
import { ProvidersModule } from './providers/providers.module';
import { ShopifyModule } from './shopify/shopify.module';
import { SyncEngineModule } from './sync-engine/sync-engine.module';
import { SyncJobsModule } from './sync-jobs/sync-jobs.module';
import { SyncResourcesModule } from './sync-resources/sync-resources.module';

/**
 * Root module: global infrastructure plus one module per feature folder.
 * Module dependencies: see docs/tech-debt/integration-module-split.md.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    EventBusModule,
    SyncResourcesModule,
    ProvidersModule,
    ConnectionsModule,
    LogsModule,
    SyncJobsModule,
    MappingsModule,
    CollectionRulesModule,
    SyncEngineModule,
    ManualSyncModule,
    ShopifyModule,
    AppProxyModule,
  ],
  controllers: [HealthController],
})
export class IntegrationModule {}
