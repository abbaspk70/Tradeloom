import {
  Controller,
  Get,
  Put,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import { MESSAGE_PATTERNS, SERVICES } from '@app/shared';

/**
 * ShopifyController (API Gateway)
 *
 * HTTP endpoints for Shopify-specific operations.
 * Routes to integration-service via TCP.
 */
@Controller('integrations/shopify')
@UseGuards(JwtAuthGuard, TenantGuard)
export class ShopifyController {
  constructor(
    @Inject(SERVICES.INTEGRATION) private readonly integrationClient: ClientProxy,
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
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_GET_SALES_CHANNELS, {
        tenantId,
        connectionId,
      }),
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
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_GET_CONFIG, {
        tenantId,
        connectionId,
      }),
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
    @Body() body: { salesChannelIds?: string[]; autoPublishCollections?: boolean },
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_UPDATE_CONFIG, {
        tenantId,
        connectionId,
        config: body,
      }),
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
    @Body() body: { syncResourceId: string; publicationIds?: string[] },
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_PUBLISH_COLLECTION, {
        tenantId,
        connectionId,
        syncResourceId: body.syncResourceId,
        publicationIds: body.publicationIds,
      }),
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
    @Body() body: { syncResourceId: string; publicationIds: string[] },
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_UNPUBLISH_COLLECTION, {
        tenantId,
        connectionId,
        syncResourceId: body.syncResourceId,
        publicationIds: body.publicationIds,
      }),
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
    @Body() body: { syncResourceIds?: string[] },
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_BULK_PUBLISH_COLLECTIONS, {
        tenantId,
        connectionId,
        syncResourceIds: body.syncResourceIds,
      }),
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
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_GET_COLLECTION_PUBLICATION_STATUS, {
        tenantId,
        connectionId,
        syncResourceId,
      }),
    );
  }

  /**
   * Get a Shopify menu by handle
   * GET /integrations/shopify/menu?handle=main-menu
   */
  @Get('menu')
  getMenu(
    @TenantId() tenantId: string,
    @Query('handle') handle: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_GET_MENU, {
        tenantId,
        menuHandle: handle,
      }),
    );
  }

  /**
   * Sync a Shopify navigation menu from nodes
   * POST /integrations/shopify/menu-sync
   */
  @Post('menu-sync')
  syncMenu(
    @TenantId() tenantId: string,
    @Body() body: { menuHandle: string; menuTitle: string; nodeGroupId?: string; titleField?: string },
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SHOPIFY_SYNC_MENU, {
        tenantId,
        menuHandle: body.menuHandle,
        menuTitle: body.menuTitle,
        nodeGroupId: body.nodeGroupId,
        titleField: body.titleField,
      }),
    );
  }
}
