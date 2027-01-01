import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { ClientsProviderAsyncOptions } from '@nestjs/microservices';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { THROTTLER_OPTIONS } from './throttle';
import { MicroserviceErrorsFilter } from './filters/microservice-errors.filter';
import { SERVICES } from '@app/shared';
import { AuthController } from './controllers/auth.controller';
import { ApiTokenController } from './controllers/api-token.controller';
import { TeamController } from './controllers/team.controller';
import { SignupReviewController } from './controllers/signup-review.controller';
import { OwnerController } from './controllers/owner.controller';
import { OwnerDemosController } from './controllers/owner-demos.controller';
import { PlanController } from './controllers/plan.controller';
import { ClientErrorsController } from './controllers/client-errors.controller';
import { CompanyController } from './controllers/company.controller';
import { BillingController } from './controllers/billing.controller';
import { StripeWebhookController } from './controllers/stripe-webhook.controller';
import { OAuthController } from './controllers/oauth.controller';
import { ContentDraftController } from './controllers/content-draft.controller';
import { ServiceDraftController } from './controllers/service-draft.controller';
import { EntityDraftController } from './controllers/entity-draft.controller';
import { TradeInDraftController } from './controllers/trade-in-draft.controller';
import { ChatDraftController } from './controllers/chat-draft.controller';
import { HealthController } from './controllers/health.controller';
import { TenantController } from './controllers/tenant.controller';
import { EntityController } from './controllers/entity.controller';
import { NodeController } from './controllers/node.controller';
import { NodeGroupController } from './controllers/node-group.controller';
import { NodeTypeController } from './controllers/node-type.controller';
import { ImageController } from './controllers/image.controller';
import { ServiceTemplateController } from './controllers/service-template.controller';
import { CustomFieldController } from './controllers/custom-field.controller';
import { BusinessProfileController } from './controllers/business-profile.controller';
import { ShopLocationController } from './controllers/shop-location.controller';
import { ServiceController } from './controllers/service.controller';
import { EntityTypeController } from './controllers/entity-type.controller';
import { EntityAttributeController } from './controllers/entity-attribute.controller';
import { TradeInController } from './controllers/trade-in.controller';
import { EmailController } from './controllers/email.controller';
import { EmailTemplateController } from './controllers/email-template.controller';
import { TradeInProxyController } from './controllers/trade-in-proxy.controller';
import {
  EntityAttributeValueController,
  EntityAttributeValuesController,
} from './controllers/entity-attribute-value.controller';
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
import { ChatController } from './controllers/chat.controller';
import { ChatWidgetController } from './controllers/chat-widget.controller';
import { DemoLinkController } from './controllers/demo-link.controller';
import { ChatLeadController } from './controllers/chat-lead.controller';

// Each downstream service is a TCP client at <PREFIX>_SERVICE_HOST / _PORT
const tcpClient = (
  name: string,
  envPrefix: string,
  defaultPort: number,
): ClientsProviderAsyncOptions => ({
  name,
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    transport: Transport.TCP,
    options: {
      host: config.get<string>(`${envPrefix}_SERVICE_HOST`) || 'localhost',
      port: parseInt(
        config.get<string>(`${envPrefix}_SERVICE_PORT`) || String(defaultPort),
        10,
      ),
    },
  }),
});

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    ThrottlerModule.forRoot(THROTTLER_OPTIONS),
    ClientsModule.registerAsync([
      tcpClient(SERVICES.AUTH, 'AUTH', 4002),
      tcpClient(SERVICES.TENANT, 'TENANT', 4001),
      tcpClient(SERVICES.ENTITY, 'ENTITY', 4003),
      tcpClient(SERVICES.NODE, 'NODE', 4004),
      tcpClient(SERVICES.IMAGE, 'IMAGE', 4005),
      tcpClient(SERVICES.SERVICE, 'SERVICE', 4006),
      tcpClient(SERVICES.INTEGRATION, 'INTEGRATION', 4007),
      tcpClient(SERVICES.NOTIFICATION, 'NOTIFICATION', 4008),
      tcpClient(SERVICES.CHAT, 'CHAT', 4009),
      tcpClient(SERVICES.BILLING, 'BILLING', 4012),
    ]),
  ],
  controllers: [
    HealthController,
    AuthController,
    ApiTokenController,
    TeamController,
    SignupReviewController,
    OwnerController,
    OwnerDemosController,
    PlanController,
    CompanyController,
    ClientErrorsController,
    BillingController,
    StripeWebhookController,
    ChatController,
    ChatWidgetController,
    DemoLinkController,
    ChatLeadController,
    OAuthController,
    ContentDraftController,
    ServiceDraftController,
    EntityDraftController,
    TradeInDraftController,
    ChatDraftController,
    TenantController,
    BusinessProfileController,
    ShopLocationController,
    EntityController,
    EntityTypeController,
    EntityVariantController,
    NodeController,
    NodeGroupController,
    NodeTypeController,
    ImageController,
    ServiceTemplateController,
    CustomFieldController,
    ServiceController,
    EntityAttributeController,
    TradeInProxyController,
    TradeInController,
    EmailController,
    EmailTemplateController,
    EntityAttributeValueController,
    EntityAttributeValuesController,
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
    // First: a throttled request never reaches the token check (an auth-service call)
    { provide: APP_GUARD, useClass: ThrottlerGuard },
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
