import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { SyncResourcesModule } from '../sync-resources/sync-resources.module';
import { ShopifyController } from './shopify.controller';
import { ShopifyService } from './shopify.service';
import { MenuSyncService } from './menu-sync.service';
import { UnusedImageFilesService } from './unused-image-files.service';
import { ActiveShopifyConnection } from './active-shopify-connection';
import { StoreProductsService } from './store-products.service';

/**
 * Shopify-specific operations: config, collection publishing, menu sync and its
 * preview, unused image files, store product counts.
 */
@Module({
  imports: [ProvidersModule, SyncResourcesModule],
  controllers: [ShopifyController],
  providers: [
    ActiveShopifyConnection,
    ShopifyService,
    MenuSyncService,
    StoreProductsService,
    UnusedImageFilesService,
  ],
})
export class ShopifyModule {}
