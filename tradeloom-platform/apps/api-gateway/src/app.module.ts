import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { MicroserviceErrorsFilter } from './filters/microservice-errors.filter';
import { SERVICES } from '@app/shared';
import { AuthController } from './controllers/auth.controller';
import { HealthController } from './controllers/health.controller';
import { TenantController } from './controllers/tenant.controller';
import { EntityController } from './controllers/entity.controller';
import { NodeController } from './controllers/node.controller';
import { NodeGroupController } from './controllers/node-group.controller';
import { NodeTypeController } from './controllers/node-type.controller';
import { ImageController } from './controllers/image.controller';
import { ServiceTemplateController } from './controllers/service-template.controller';
import { ServiceController } from './controllers/service.controller';
import { EntityTypeController } from './controllers/entity-type.controller';
import { EntityAttributeController } from './controllers/entity-attribute.controller';
import { EntityAttributeValueController } from './controllers/entity-attribute-value.controller';
import { EntityVariantController } from './controllers/entity-variant.controller';
import { ExternalConnectionController } from './controllers/external-connection.controller';
import { SyncResourceController } from './controllers/sync-resource.controller';
import { SyncJobController } from './controllers/sync-job.controller';
import { MappingSetController } from './controllers/mapping-set.controller';
import { FieldMappingController } from './controllers/field-mapping.controller';
import { IntegrationLogController } from './controllers/integration-log.controller';
import { ProviderMetadataController } from './controllers/provider-metadata.controller';
import { ResourceTypeController } from './controllers/resource-type.controller';
import { QueueMonitorController } from './controllers/queue-monitor.controller';
import { SyncTargetConfigController } from './controllers/sync-target-config.controller';
import { ManualSyncController } from './controllers/manual-sync.controller';
import { ManualUnsyncController } from './controllers/manual-unsync.controller';
import { CollectionRuleSetTemplateController } from './controllers/collection-rule-set-template.controller';
import { CollectionRuleOverrideController } from './controllers/collection-rule-override.controller';
import { ShopifyController } from './controllers/shopify.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { TenantGuard } from './guards/tenant.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    ClientsModule.registerAsync([
      {
        name: SERVICES.AUTH,
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: configService.get('AUTH_SERVICE_HOST') || 'localhost',
            port: parseInt(
              configService.get('AUTH_SERVICE_PORT') || '4002',
              10,
            ),
          },
        }),
        inject: [ConfigService],
      },
      {
        name: SERVICES.TENANT,
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: configService.get('TENANT_SERVICE_HOST') || 'localhost',
            port: parseInt(
              configService.get('TENANT_SERVICE_PORT') || '4001',
              10,
            ),
          },
        }),
        inject: [ConfigService],
      },
      {
        name: SERVICES.ENTITY,
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: configService.get('ENTITY_SERVICE_HOST') || 'localhost',
            port: parseInt(
              configService.get('ENTITY_SERVICE_PORT') || '4003',
              10,
            ),
          },
        }),
        inject: [ConfigService],
      },
      {
        name: SERVICES.NODE,
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: configService.get('NODE_SERVICE_HOST') || 'localhost',
            port: parseInt(
              configService.get('NODE_SERVICE_PORT') || '4004',
              10,
            ),
          },
        }),
        inject: [ConfigService],
      },
      {
        name: SERVICES.IMAGE,
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: configService.get('IMAGE_SERVICE_HOST') || 'localhost',
            port: parseInt(
              configService.get('IMAGE_SERVICE_PORT') || '4005',
              10,
            ),
          },
        }),
        inject: [ConfigService],
      },
      {
        name: SERVICES.SERVICE,
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: configService.get('SERVICE_SERVICE_HOST') || 'localhost',
            port: parseInt(
              configService.get('SERVICE_SERVICE_PORT') || '4006',
              10,
            ),
          },
        }),
        inject: [ConfigService],
      },
      {
        name: SERVICES.INTEGRATION,
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: configService.get('INTEGRATION_SERVICE_HOST') || 'localhost',
            port: parseInt(
              configService.get('INTEGRATION_SERVICE_PORT') || '4007',
              10,
            ),
          },
        }),
        inject: [ConfigService],
      },
    ]),
  ],
  controllers: [
    HealthController,
    AuthController,
    TenantController,
    EntityController,
    EntityTypeController,
    EntityVariantController,
    NodeController,
    NodeGroupController,
    NodeTypeController,
    ImageController,
    ServiceTemplateController,
    ServiceController,
    EntityAttributeController,
    EntityAttributeValueController,
    ExternalConnectionController,
    SyncResourceController,
    SyncJobController,
    MappingSetController,
    FieldMappingController,
    IntegrationLogController,
    ProviderMetadataController,
    ResourceTypeController,
    QueueMonitorController,
    SyncTargetConfigController,
    ManualSyncController,
    ManualUnsyncController,
    CollectionRuleSetTemplateController,
    CollectionRuleOverrideController,
    ShopifyController,
  ],
  providers: [
    // Map { status, message } errors from TCP services to HTTP responses
    { provide: APP_FILTER, useClass: MicroserviceErrorsFilter },
    {
      provide: APP_GUARD,
      useClass: TenantGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
