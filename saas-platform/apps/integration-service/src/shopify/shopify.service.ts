import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ExternalConnection, Prisma } from '@prisma/client';
import { PrismaService } from '@app/shared';
import {
  ShopifyApiService,
  ShopifyCredentials,
  ShopifySalesChannel,
} from '../providers/shopify/shopify-api.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';

export interface ShopifyConfig {
  salesChannelIds: string[];
  autoPublishCollections: boolean;
}

export interface CollectionPublicationStatus {
  syncResourceId: string;
  resourceId: string;
  externalId: string;
  externalHandle: string | null;
  publishedToChannels: string[];
  unpublishedChannels: string[];
}

/**
 * ShopifyService
 *
 * Handles Shopify-specific configuration and operations:
 * - Sales channel management
 * - Collection publication
 * - Provider-specific settings
 */
@Injectable()
export class ShopifyService {
  private readonly logger = new Logger(ShopifyService.name);

  constructor(
    private readonly connectionCredentials: ConnectionCredentialsService,
    private readonly prisma: PrismaService,
    private readonly shopifyApiService: ShopifyApiService,
  ) {}

  /**
   * Get connection by ID and verify it's a Shopify connection
   */
  private async getShopifyConnection(tenantId: string, connectionId: string) {
    const connection = await this.prisma.externalConnection.findFirst({
      where: {
        id: connectionId,
        tenantId,
        provider: 'shopify',
      },
    });

    if (!connection) {
      throw new NotFoundException(
        `Shopify connection ${connectionId} not found`,
      );
    }

    return connection;
  }

  /**
   * Get credentials from connection
   */
  private getCredentials(connection: ExternalConnection): ShopifyCredentials {
    return this.connectionCredentials.read<ShopifyCredentials>(connection);
  }

  /**
   * Get available sales channels from Shopify store
   */
  async getSalesChannels(
    tenantId: string,
    connectionId: string,
  ): Promise<ShopifySalesChannel[]> {
    const connection = await this.getShopifyConnection(tenantId, connectionId);
    const credentials = this.getCredentials(connection);

    return this.shopifyApiService.getPublications(credentials);
  }

  /**
   * Get current Shopify configuration for a connection
   */
  async getConfig(
    tenantId: string,
    connectionId: string,
  ): Promise<ShopifyConfig> {
    const connection = await this.getShopifyConnection(tenantId, connectionId);
    const credentials = this.getCredentials(connection);

    return {
      salesChannelIds: credentials.sales_channel_ids || [],
      autoPublishCollections: credentials.auto_publish_collections !== false,
    };
  }

  /**
   * Update Shopify configuration for a connection
   * Merges new config into existing credentials JSON
   */
  async updateConfig(
    tenantId: string,
    connectionId: string,
    config: Partial<ShopifyConfig>,
  ): Promise<ShopifyConfig> {
    const connection = await this.getShopifyConnection(tenantId, connectionId);
    const credentials = this.getCredentials(connection);

    // Merge new config into credentials
    const updatedCredentials: ShopifyCredentials = {
      ...credentials,
      ...(config.salesChannelIds !== undefined && {
        sales_channel_ids: config.salesChannelIds,
      }),
      ...(config.autoPublishCollections !== undefined && {
        auto_publish_collections: config.autoPublishCollections,
      }),
    };

    // Update connection
    await this.prisma.externalConnection.update({
      where: { id: connectionId },
      data: {
        credentials: this.connectionCredentials.seal(
          tenantId,
          connection.provider,
          updatedCredentials as unknown as Record<string, unknown>,
        ) as Prisma.InputJsonValue,
      },
    });

    this.logger.log(`Updated Shopify config for connection ${connectionId}`);

    return {
      salesChannelIds: updatedCredentials.sales_channel_ids || [],
      autoPublishCollections:
        updatedCredentials.auto_publish_collections !== false,
    };
  }

  /**
   * Publish a single collection to configured sales channels
   */
  async publishCollection(
    tenantId: string,
    connectionId: string,
    syncResourceId: string,
    publicationIds?: string[], // If not provided, use configured channels
  ): Promise<{ published: string[]; errors: string[] }> {
    const connection = await this.getShopifyConnection(tenantId, connectionId);
    const credentials = this.getCredentials(connection);

    // Get the sync resource
    const syncResource = await this.prisma.syncResource.findFirst({
      where: {
        id: syncResourceId,
        tenantId,
        provider: 'shopify',
        targetType: 'collection',
      },
    });

    if (!syncResource) {
      throw new NotFoundException(`Sync resource ${syncResourceId} not found`);
    }

    if (!syncResource.externalId) {
      throw new Error(`Collection not synced yet - no external ID`);
    }

    // Use provided publication IDs or fall back to configured channels
    const channelsToPublish = publicationIds?.length
      ? publicationIds
      : credentials.sales_channel_ids || [];

    if (!channelsToPublish.length) {
      return { published: [], errors: ['No sales channels configured'] };
    }

    const result = await this.shopifyApiService.publishCollection(
      credentials,
      syncResource.externalId,
      channelsToPublish,
    );

    this.logger.log(
      `Published collection ${syncResource.externalId} to ${result.published.length} channels`,
    );

    return result;
  }

  /**
   * Unpublish a collection from sales channels
   */
  async unpublishCollection(
    tenantId: string,
    connectionId: string,
    syncResourceId: string,
    publicationIds: string[],
  ): Promise<void> {
    const connection = await this.getShopifyConnection(tenantId, connectionId);
    const credentials = this.getCredentials(connection);

    const syncResource = await this.prisma.syncResource.findFirst({
      where: {
        id: syncResourceId,
        tenantId,
        provider: 'shopify',
        targetType: 'collection',
      },
    });

    if (!syncResource?.externalId) {
      throw new NotFoundException(
        `Sync resource ${syncResourceId} not found or not synced`,
      );
    }

    await this.shopifyApiService.unpublishCollection(
      credentials,
      syncResource.externalId,
      publicationIds,
    );

    this.logger.log(
      `Unpublished collection ${syncResource.externalId} from ${publicationIds.length} channels`,
    );
  }

  /**
   * Bulk publish all synced collections to configured channels
   */
  async bulkPublishCollections(
    tenantId: string,
    connectionId: string,
    syncResourceIds?: string[], // If not provided, publish all synced collections
  ): Promise<{
    total: number;
    succeeded: number;
    failed: number;
    results: Array<{
      syncResourceId: string;
      success: boolean;
      error?: string;
    }>;
  }> {
    const connection = await this.getShopifyConnection(tenantId, connectionId);
    const credentials = this.getCredentials(connection);

    const channelsToPublish = credentials.sales_channel_ids || [];
    if (!channelsToPublish.length) {
      return {
        total: 0,
        succeeded: 0,
        failed: 0,
        results: [],
      };
    }

    // Get sync resources to publish
    const whereClause: {
      tenantId: string;
      provider: string;
      targetType: string;
      syncStatus: string;
      externalId: { not: null };
      id?: { in: string[] };
    } = {
      tenantId,
      provider: 'shopify',
      targetType: 'collection',
      syncStatus: 'synced',
      externalId: { not: null },
    };

    if (syncResourceIds?.length) {
      whereClause.id = { in: syncResourceIds };
    }

    const syncResources = await this.prisma.syncResource.findMany({
      where: whereClause,
    });

    const results: Array<{
      syncResourceId: string;
      success: boolean;
      error?: string;
    }> = [];
    let succeeded = 0;
    let failed = 0;

    for (const sr of syncResources) {
      try {
        if (!sr.externalId) continue;

        const result = await this.shopifyApiService.publishCollection(
          credentials,
          sr.externalId,
          channelsToPublish,
        );

        if (result.errors.length > 0) {
          results.push({
            syncResourceId: sr.id,
            success: false,
            error: result.errors.join(', '),
          });
          failed++;
        } else {
          results.push({ syncResourceId: sr.id, success: true });
          succeeded++;
        }
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        results.push({
          syncResourceId: sr.id,
          success: false,
          error: errorMessage,
        });
        failed++;
      }
    }

    this.logger.log(
      `Bulk publish complete: ${succeeded} succeeded, ${failed} failed out of ${syncResources.length}`,
    );

    return {
      total: syncResources.length,
      succeeded,
      failed,
      results,
    };
  }

  /**
   * Get publication status for a collection
   */
  async getCollectionPublicationStatus(
    tenantId: string,
    connectionId: string,
    syncResourceId: string,
  ): Promise<CollectionPublicationStatus> {
    const connection = await this.getShopifyConnection(tenantId, connectionId);
    const credentials = this.getCredentials(connection);

    const syncResource = await this.prisma.syncResource.findFirst({
      where: {
        id: syncResourceId,
        tenantId,
        provider: 'shopify',
        targetType: 'collection',
      },
    });

    if (!syncResource) {
      throw new NotFoundException(`Sync resource ${syncResourceId} not found`);
    }

    if (!syncResource.externalId) {
      return {
        syncResourceId,
        resourceId: syncResource.resourceId,
        externalId: '',
        externalHandle: syncResource.externalHandle,
        publishedToChannels: [],
        unpublishedChannels: credentials.sales_channel_ids || [],
      };
    }

    const publishedChannels =
      await this.shopifyApiService.getCollectionPublicationStatus(
        credentials,
        syncResource.externalId,
      );

    const configuredChannels = credentials.sales_channel_ids || [];
    const unpublishedChannels = configuredChannels.filter(
      (ch) => !publishedChannels.includes(ch),
    );

    return {
      syncResourceId,
      resourceId: syncResource.resourceId,
      externalId: syncResource.externalId,
      externalHandle: syncResource.externalHandle,
      publishedToChannels: publishedChannels,
      unpublishedChannels,
    };
  }

  /**
   * Get all synced collections with their publication status
   */
  async getSyncedCollections(
    tenantId: string,
    connectionId: string,
  ): Promise<
    Array<{
      syncResourceId: string;
      resourceId: string;
      resourceType: string;
      externalId: string | null;
      externalHandle: string | null;
      syncStatus: string;
      lastSyncedAt: Date | null;
    }>
  > {
    // Verify connection exists
    await this.getShopifyConnection(tenantId, connectionId);

    const syncResources = await this.prisma.syncResource.findMany({
      where: {
        tenantId,
        provider: 'shopify',
        targetType: 'collection',
      },
      orderBy: { updatedAt: 'desc' },
    });

    return syncResources.map((sr) => ({
      syncResourceId: sr.id,
      resourceId: sr.resourceId,
      resourceType: sr.resourceType,
      externalId: sr.externalId,
      externalHandle: sr.externalHandle,
      syncStatus: sr.syncStatus,
      lastSyncedAt: sr.lastSyncedAt,
    }));
  }
}
