import { Module } from '@nestjs/common';
import { SyncResourcesModule } from '../sync-resources/sync-resources.module';
import { ProviderMetadataController } from './provider-metadata.controller';
import { ShopifyApiService } from './shopify/shopify-api.service';
import { ProviderRegistry } from './provider.registry';

/**
 * Provider adapters (ProviderRegistry), the Shopify GraphQL client and provider metadata endpoints.
 */
@Module({
  imports: [SyncResourcesModule],
  controllers: [ProviderMetadataController],
  providers: [ShopifyApiService, ProviderRegistry],
  exports: [ShopifyApiService, ProviderRegistry],
})
export class ProvidersModule {}
