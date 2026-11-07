import { Module } from '@nestjs/common';
import { SyncResourcesModule } from '../sync-resources/sync-resources.module';
import { CollectionRulesModule } from '../collection-rules/collection-rules.module';
import { ProviderMetadataController } from './provider-metadata.controller';
import { SourceFieldsService } from './source-fields.service';
import { TargetFieldsService } from './target-fields.service';
import { ShopifyApiService } from './shopify/shopify-api.service';
import { ShopifySyncTarget } from './shopify/shopify-sync-target';
import { ProviderRegistry } from './provider.registry';
import { ConnectionCredentialsService } from './connection-credentials.service';
import { CredentialsEncryptionMigration } from './credentials-encryption.migration';

/**
 * Provider adapters (ProviderRegistry), the Shopify API client, the Shopify sync
 * target and provider metadata endpoints.
 */
@Module({
  imports: [SyncResourcesModule, CollectionRulesModule],
  controllers: [ProviderMetadataController],
  providers: [
    ShopifyApiService,
    ShopifySyncTarget,
    ProviderRegistry,
    ConnectionCredentialsService,
    CredentialsEncryptionMigration,
    SourceFieldsService,
    TargetFieldsService,
  ],
  exports: [
    ShopifyApiService,
    ShopifySyncTarget,
    ProviderRegistry,
    ConnectionCredentialsService,
  ],
})
export class ProvidersModule {}
