import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { SyncResourcesModule } from '../sync-resources/sync-resources.module';
import { ShopifyController } from './shopify.controller';
import { ShopifyService } from './shopify.service';
import { MenuSyncService } from './menu-sync.service';

/**
 * Shopify-specific operations: config, collection publishing, menu sync.
 */
@Module({
  imports: [ProvidersModule, SyncResourcesModule],
  controllers: [ShopifyController],
  providers: [ShopifyService, MenuSyncService],
})
export class ShopifyModule {}
