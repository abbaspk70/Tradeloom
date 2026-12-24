import {
  Controller,
  Get,
  Put,
  Post,
  Param,
  UseGuards,
  Inject,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import { MESSAGE_PATTERNS, SERVICES, sendMessage } from '@app/shared';
import { ADMIN_ROLES, ALL_ROLES, Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import {
  BulkPublishCollectionsBodySchema,
  DeleteUnusedImageFilesSchema,
  PublishCollectionBodySchema,
  ShopifyConfigBodySchema,
  ShopifyMenuQuerySchema,
  ShopifyProductCountQuerySchema,
  SyncMenuBodySchema,
  UnpublishCollectionBodySchema,
} from '@app/shared';
import type {
  BulkPublishCollectionsBody,
  DeleteUnusedImageFilesBody,
  PublishCollectionBody,
  ShopifyConfigBody,
  ShopifyMenuQuery,
  ShopifyProductCountQuery,
  SyncMenuBody,
  UnpublishCollectionBody,
} from '@app/shared';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

/**
 * ShopifyController (API Gateway)
 *
 * HTTP endpoints for Shopify-specific operations.
 * Routes to integration-service via TCP.
 */
// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/shopify')
@UseGuards(JwtAuthGuard, TenantGuard)
export class ShopifyController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  /**
   * Get available sales channels from Shopify store
   * GET /integrations/shopify/:connectionId/sales-channels
   */
  @Get(':connectionId/sales-channels')
  getSalesChannels(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_GET_SALES_CHANNELS,
      {
        tenantId,
        connectionId,
      },
    );
  }

  /**
   * Get current Shopify configuration for a connection
   * GET /integrations/shopify/:connectionId/config
   */
  @Get(':connectionId/config')
  getConfig(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_GET_CONFIG,
      {
        tenantId,
        connectionId,
      },
    );
  }

  /**
   * Update Shopify configuration for a connection
   * PUT /integrations/shopify/:connectionId/config
   */
  @Put(':connectionId/config')
  updateConfig(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
    @ZodBody(ShopifyConfigBodySchema) body: ShopifyConfigBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_UPDATE_CONFIG,
      {
        tenantId,
        connectionId,
        config: body,
      },
    );
  }

  /**
   * Publish a single collection to sales channels
   * POST /integrations/shopify/:connectionId/publish
   */
  @Post(':connectionId/publish')
  publishCollection(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
    @ZodBody(PublishCollectionBodySchema) body: PublishCollectionBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_PUBLISH_COLLECTION,
      {
        tenantId,
        connectionId,
        syncResourceId: body.syncResourceId,
        publicationIds: body.publicationIds,
      },
    );
  }

  /**
   * Unpublish a collection from sales channels
   * POST /integrations/shopify/:connectionId/unpublish
   */
  @Post(':connectionId/unpublish')
  unpublishCollection(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
    @ZodBody(UnpublishCollectionBodySchema) body: UnpublishCollectionBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_UNPUBLISH_COLLECTION,
      {
        tenantId,
        connectionId,
        syncResourceId: body.syncResourceId,
        publicationIds: body.publicationIds,
      },
    );
  }

  /**
   * Bulk publish all synced collections to configured channels
   * POST /integrations/shopify/:connectionId/bulk-publish
   */
  @Post(':connectionId/bulk-publish')
  bulkPublishCollections(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
    @ZodBody(BulkPublishCollectionsBodySchema) body: BulkPublishCollectionsBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_BULK_PUBLISH_COLLECTIONS,
      {
        tenantId,
        connectionId,
        syncResourceIds: body.syncResourceIds,
      },
    );
  }

  /**
   * Get publication status for a collection
   * GET /integrations/shopify/:connectionId/collection/:syncResourceId/publication-status
   */
  @Get(':connectionId/collection/:syncResourceId/publication-status')
  getCollectionPublicationStatus(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
    @Param('syncResourceId') syncResourceId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_GET_COLLECTION_PUBLICATION_STATUS,
      {
        tenantId,
        connectionId,
        syncResourceId,
      },
    );
  }

  /**
   * Get a Shopify menu by handle
   * GET /integrations/shopify/menu?handle=main-menu
   */
  @Get('menu')
  getMenu(
    @TenantId() tenantId: string,
    @ZodQuery(ShopifyMenuQuerySchema) query: ShopifyMenuQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_GET_MENU,
      {
        tenantId,
        menuHandle: query.handle,
      },
    );
  }

  /**
   * Sync a Shopify navigation menu from nodes
   * POST /integrations/shopify/menu-sync
   */
  @Post('menu-sync')
  syncMenu(
    @TenantId() tenantId: string,
    @ZodBody(SyncMenuBodySchema) body: SyncMenuBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_SYNC_MENU,
      {
        tenantId,
        menuHandle: body.menuHandle,
        menuTitle: body.menuTitle,
        nodeGroupId: body.nodeGroupId,
        titleField: body.titleField,
      },
    );
  }

  /**
   * What a menu sync with the same body would change; nothing is written
   * POST /integrations/shopify/menu-sync/preview
   */
  @ApiTokenScopes('content:read')
  @Roles(...ALL_ROLES) // Staff drafts with Claude, which reads these
  @Post('menu-sync/preview')
  @HttpCode(HttpStatus.OK)
  previewMenu(
    @TenantId() tenantId: string,
    @ZodBody(SyncMenuBodySchema) body: SyncMenuBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_PREVIEW_MENU,
      {
        tenantId,
        menuHandle: body.menuHandle,
        nodeGroupId: body.nodeGroupId,
        titleField: body.titleField,
      },
    );
  }

  /**
   * Active products in the store with a tag and/or product type
   * GET /integrations/shopify/product-count?tag=…&productType=…
   */
  @ApiTokenScopes('content:read')
  @Roles(...ALL_ROLES) // Staff drafts with Claude, which reads these
  @Get('product-count')
  productCount(
    @TenantId() tenantId: string,
    @ZodQuery(ShopifyProductCountQuerySchema) query: ShopifyProductCountQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_PRODUCT_COUNT,
      { tenantId, ...query },
    );
  }

  /**
   * Images Tradeloom uploaded to Shopify Files that no record uses any more
   * GET /integrations/shopify/:connectionId/unused-image-files
   */
  @Get(':connectionId/unused-image-files')
  unusedImageFiles(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_UNUSED_IMAGE_FILES,
      { tenantId, connectionId },
    );
  }

  /**
   * Deletes the chosen unused files from Shopify (those still unused)
   * POST /integrations/shopify/:connectionId/unused-image-files/delete
   */
  @Post(':connectionId/unused-image-files/delete')
  deleteUnusedImageFiles(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
    @ZodBody(DeleteUnusedImageFilesSchema) body: DeleteUnusedImageFilesBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_DELETE_UNUSED_IMAGE_FILES,
      { tenantId, connectionId, ids: body.ids },
    );
  }

  /**
   * Store entries whose template is not the one their type's sync target config
   * names (reads the store, writes nothing)
   * GET /integrations/shopify/:connectionId/template-check
   */
  @Get(':connectionId/template-check')
  templateCheck(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_TEMPLATE_CHECK,
      { tenantId, connectionId },
    );
  }

  /**
   * The published theme's templates a sync target config can name (reads the theme)
   * GET /integrations/shopify/:connectionId/theme-templates
   */
  @Get(':connectionId/theme-templates')
  themeTemplates(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SHOPIFY_THEME_TEMPLATES,
      { tenantId, connectionId },
    );
  }
}
