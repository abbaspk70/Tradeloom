import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { ShopifyService } from './shopify.service';
import { MenuSyncService } from './menu-sync.service';

/**
 * ShopifyController
 *
 * Message pattern handlers for Shopify-specific operations.
 * Handles sales channel management, collection publication, and menu sync.
 */
@Controller()
export class ShopifyController {
  constructor(
    private readonly shopifyService: ShopifyService,
    private readonly menuSyncService: MenuSyncService,
  ) {}

  /**
   * Get available sales channels from Shopify store
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_GET_SALES_CHANNELS)
  async getSalesChannels(
    @Payload() data: { tenantId: string; connectionId: string },
  ) {
    return this.shopifyService.getSalesChannels(
      data.tenantId,
      data.connectionId,
    );
  }

  /**
   * Get current Shopify configuration for a connection
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_GET_CONFIG)
  async getConfig(@Payload() data: { tenantId: string; connectionId: string }) {
    return this.shopifyService.getConfig(data.tenantId, data.connectionId);
  }

  /**
   * Update Shopify configuration for a connection
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_UPDATE_CONFIG)
  async updateConfig(
    @Payload()
    data: {
      tenantId: string;
      connectionId: string;
      config: {
        salesChannelIds?: string[];
        autoPublishCollections?: boolean;
      };
    },
  ) {
    return this.shopifyService.updateConfig(
      data.tenantId,
      data.connectionId,
      data.config,
    );
  }

  /**
   * Publish a single collection to sales channels
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_PUBLISH_COLLECTION)
  async publishCollection(
    @Payload()
    data: {
      tenantId: string;
      connectionId: string;
      syncResourceId: string;
      publicationIds?: string[];
    },
  ) {
    return this.shopifyService.publishCollection(
      data.tenantId,
      data.connectionId,
      data.syncResourceId,
      data.publicationIds,
    );
  }

  /**
   * Unpublish a collection from sales channels
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_UNPUBLISH_COLLECTION)
  async unpublishCollection(
    @Payload()
    data: {
      tenantId: string;
      connectionId: string;
      syncResourceId: string;
      publicationIds: string[];
    },
  ) {
    return this.shopifyService.unpublishCollection(
      data.tenantId,
      data.connectionId,
      data.syncResourceId,
      data.publicationIds,
    );
  }

  /**
   * Bulk publish all synced collections to configured channels
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_BULK_PUBLISH_COLLECTIONS)
  async bulkPublishCollections(
    @Payload()
    data: {
      tenantId: string;
      connectionId: string;
      syncResourceIds?: string[];
    },
  ) {
    return this.shopifyService.bulkPublishCollections(
      data.tenantId,
      data.connectionId,
      data.syncResourceIds,
    );
  }

  /**
   * Get publication status for a collection
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_GET_COLLECTION_PUBLICATION_STATUS)
  async getCollectionPublicationStatus(
    @Payload()
    data: {
      tenantId: string;
      connectionId: string;
      syncResourceId: string;
    },
  ) {
    return this.shopifyService.getCollectionPublicationStatus(
      data.tenantId,
      data.connectionId,
      data.syncResourceId,
    );
  }

  /**
   * Get a Shopify navigation menu by handle
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_GET_MENU)
  async getMenu(@Payload() data: { tenantId: string; menuHandle: string }) {
    return this.menuSyncService.getMenu(data.tenantId, data.menuHandle);
  }

  /**
   * Sync a Shopify navigation menu from nodes
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_SYNC_MENU)
  async syncMenu(
    @Payload()
    data: {
      tenantId: string;
      menuHandle: string;
      menuTitle: string;
      nodeGroupId?: string;
      titleField?: string;
    },
  ) {
    return this.menuSyncService.syncMenu(
      data.tenantId,
      data.menuHandle,
      data.menuTitle,
      data.nodeGroupId,
      data.titleField,
    );
  }
}
