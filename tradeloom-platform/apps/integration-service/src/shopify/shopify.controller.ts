import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { ShopifyService } from './shopify.service';
import { MenuSyncService } from './menu-sync.service';
import { UnusedImageFilesService } from './unused-image-files.service';
import { StoreProductsService } from './store-products.service';
import { TemplateCheckService } from './template-check.service';
import { ThemeTemplatesService } from './theme-templates.service';
import type { MessagePayload } from '@app/shared';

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
    private readonly unusedImageFiles: UnusedImageFilesService,
    private readonly storeProducts: StoreProductsService,
    private readonly templateCheck: TemplateCheckService,
    private readonly themeTemplates: ThemeTemplatesService,
  ) {}

  /**
   * Get available sales channels from Shopify store
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_GET_SALES_CHANNELS)
  async getSalesChannels(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_GET_SALES_CHANNELS>,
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
  async getConfig(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_GET_CONFIG>,
  ) {
    return this.shopifyService.getConfig(data.tenantId, data.connectionId);
  }

  /**
   * Update Shopify configuration for a connection
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_UPDATE_CONFIG)
  async updateConfig(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_UPDATE_CONFIG>,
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
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_PUBLISH_COLLECTION>,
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
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_UNPUBLISH_COLLECTION>,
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
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.SHOPIFY_BULK_PUBLISH_COLLECTIONS
    >,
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
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.SHOPIFY_GET_COLLECTION_PUBLICATION_STATUS
    >,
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
  async getMenu(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_GET_MENU>,
  ) {
    return this.menuSyncService.getMenu(data.tenantId, data.menuHandle);
  }

  /**
   * Sync a Shopify navigation menu from nodes
   */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_SYNC_MENU)
  async syncMenu(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_SYNC_MENU>,
  ) {
    return this.menuSyncService.syncMenu(
      data.tenantId,
      data.menuHandle,
      data.menuTitle,
      data.nodeGroupId,
      data.titleField,
    );
  }

  /** What a menu sync would change, nothing written */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_PREVIEW_MENU)
  previewMenu(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_PREVIEW_MENU>,
  ) {
    return this.menuSyncService.previewMenu(
      data.tenantId,
      data.menuHandle,
      data.nodeGroupId,
      data.titleField,
    );
  }

  /** Active products in the store by tag and product type */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_PRODUCT_COUNT)
  productCount(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_PRODUCT_COUNT>,
  ) {
    const { tenantId, ...query } = data;
    return this.storeProducts.count(tenantId, query);
  }

  /** Images uploaded to Shopify Files that no record uses any more */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_UNUSED_IMAGE_FILES)
  unusedImageFilesReport(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_UNUSED_IMAGE_FILES>,
  ) {
    return this.unusedImageFiles.report(data.tenantId, data.connectionId);
  }

  /** Deletes the chosen ones that are still unused */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_DELETE_UNUSED_IMAGE_FILES)
  deleteUnusedImageFiles(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.SHOPIFY_DELETE_UNUSED_IMAGE_FILES
    >,
  ) {
    return this.unusedImageFiles.delete(
      data.tenantId,
      data.connectionId,
      data.ids,
    );
  }

  /** Store entries whose template is not the one their type's config names */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_TEMPLATE_CHECK)
  templateCheckReport(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_TEMPLATE_CHECK>,
  ) {
    return this.templateCheck.report(data.tenantId, data.connectionId);
  }

  /** The published theme's templates a sync target config can name */
  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_THEME_TEMPLATES)
  themeTemplatesList(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_THEME_TEMPLATES>,
  ) {
    return this.themeTemplates.list(data.tenantId, data.connectionId);
  }
}
