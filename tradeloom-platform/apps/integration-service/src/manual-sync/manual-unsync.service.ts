import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import type { SyncStatus } from '@prisma/client';
import { getErrorMessage, PrismaService } from '@app/shared';
import {
  ShopifyApiService,
  ShopifyCredentials,
} from '../providers/shopify/shopify-api.service';
import { IntegrationLogService } from '../logs/integration-log.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type {
  Provider,
  BulkUnsyncResult,
  ClearSyncRecordsResult,
  UnsyncResult,
} from '@app/shared';

/**
 * ManualUnsyncService
 *
 * Service for manually removing resources from external systems (e.g., Shopify)
 * without deleting them from the internal database.
 */
@Injectable()
export class ManualUnsyncService {
  private readonly logger = new Logger(ManualUnsyncService.name);

  constructor(
    private readonly connectionCredentials: ConnectionCredentialsService,
    private readonly prisma: PrismaService,
    private readonly shopifyApiService: ShopifyApiService,
    private readonly integrationLogService: IntegrationLogService,
  ) {}

  /**
   * Unsync a single entity from all external systems or a specific connection
   */
  async unsyncEntity(
    tenantId: string,
    entityId: string,
    options: { deleteFromProvider?: boolean; connectionId?: string } = {},
  ): Promise<UnsyncResult> {
    const { deleteFromProvider = true, connectionId } = options;

    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
    });
    await this.assertKnownResource(
      tenantId,
      'entity',
      entityId,
      !!entity,
      'Entity',
    );

    return this.unsyncResource(
      tenantId,
      'entity',
      entityId,
      deleteFromProvider,
      connectionId,
    );
  }

  /**
   * Unsync a single node from all external systems or a specific connection
   */
  async unsyncNode(
    tenantId: string,
    nodeId: string,
    options: { deleteFromProvider?: boolean; connectionId?: string } = {},
  ): Promise<UnsyncResult> {
    const { deleteFromProvider = true, connectionId } = options;

    const node = await this.prisma.node.findFirst({
      where: { id: nodeId, tenantId },
    });
    await this.assertKnownResource(tenantId, 'node', nodeId, !!node, 'Node');

    return this.unsyncResource(
      tenantId,
      'node',
      nodeId,
      deleteFromProvider,
      connectionId,
    );
  }

  /**
   * Unsync a single service from all external systems or a specific connection
   */
  async unsyncService(
    tenantId: string,
    serviceId: string,
    options: { deleteFromProvider?: boolean; connectionId?: string } = {},
  ): Promise<UnsyncResult> {
    const { deleteFromProvider = true, connectionId } = options;

    const service = await this.prisma.service.findFirst({
      where: { id: serviceId, tenantId },
    });
    await this.assertKnownResource(
      tenantId,
      'service',
      serviceId,
      !!service,
      'Service',
    );

    return this.unsyncResource(
      tenantId,
      'service',
      serviceId,
      deleteFromProvider,
      connectionId,
    );
  }

  /**
   * Bulk unsync multiple resources
   */
  async unsyncBulk(
    tenantId: string,
    resourceType: 'entity' | 'node' | 'service',
    resourceIds: string[],
    options: { deleteFromProvider?: boolean; connectionId?: string } = {},
  ): Promise<BulkUnsyncResult> {
    const { deleteFromProvider = true, connectionId } = options;

    const results: Array<{
      resourceId: string;
      success: boolean;
      error?: string;
    }> = [];
    let succeeded = 0;
    let failed = 0;

    for (const resourceId of resourceIds) {
      try {
        await this.unsyncResource(
          tenantId,
          resourceType,
          resourceId,
          deleteFromProvider,
          connectionId,
        );
        results.push({ resourceId, success: true });
        succeeded++;
      } catch (error) {
        const errorMessage = getErrorMessage(error);
        results.push({ resourceId, success: false, error: errorMessage });
        failed++;
        this.logger.warn(
          `Failed to unsync ${resourceType} ${resourceId}: ${errorMessage}`,
        );
      }
    }

    return {
      success: failed === 0,
      message: `Unsynced ${succeeded}/${resourceIds.length} ${resourceType}(s)`,
      total: resourceIds.length,
      succeeded,
      failed,
      results,
    };
  }

  // A resource deleted here can still have sync records (a delete the provider
  // rejected leaves 'delete_failed'), so only ids with neither are unknown
  private async assertKnownResource(
    tenantId: string,
    resourceType: string,
    resourceId: string,
    exists: boolean,
    label: string,
  ): Promise<void> {
    if (exists) return;
    const records = await this.prisma.syncResource.count({
      where: { tenantId, resourceType, resourceId },
    });
    if (records === 0) {
      throw new NotFoundException(`${label} ${resourceId} not found`);
    }
  }

  /**
   * Core unsync logic - removes resource from external system(s) and updates sync record
   */
  private async unsyncResource(
    tenantId: string,
    resourceType: string,
    resourceId: string,
    deleteFromProvider: boolean,
    connectionId?: string,
  ): Promise<UnsyncResult> {
    // Find all sync resources for this internal resource
    const whereClause: {
      tenantId: string;
      resourceType: string;
      resourceId: string;
      syncStatus?: { not: SyncStatus };
      provider?: Provider;
    } = {
      tenantId,
      resourceType,
      resourceId,
      syncStatus: { not: 'deleted' }, // Exclude already deleted
    };

    // A specific connection limits the unsync to its provider's sync records;
    // records of other providers would otherwise be deleted as "no connection"
    if (connectionId) {
      const connection = await this.prisma.externalConnection.findFirst({
        where: { id: connectionId, tenantId, isActive: true },
      });
      if (!connection) {
        throw new NotFoundException(
          `Connection ${connectionId} not found or inactive`,
        );
      }
      // Sync resources store the provider, not the connection
      whereClause.provider = connection.provider;
    }

    const syncResources = await this.prisma.syncResource.findMany({
      where: whereClause,
    });

    if (syncResources.length === 0) {
      return {
        success: true,
        message: `No sync records found for ${resourceType} ${resourceId}`,
      };
    }

    // Process each sync resource
    let deletedFromProvider = false;
    let lastSyncResourceId: string | undefined;
    let lastExternalId: string | undefined;

    for (const syncResource of syncResources) {
      lastSyncResourceId = syncResource.id;
      lastExternalId = syncResource.externalId || undefined;

      // Find the connection for this provider
      const connection = await this.prisma.externalConnection.findFirst({
        where: {
          tenantId,
          provider: syncResource.provider,
          isActive: true,
          ...(connectionId && { id: connectionId }),
        },
      });

      if (!connection) {
        this.logger.warn(
          `No active connection found for provider ${syncResource.provider}, skipping external deletion`,
        );
        // Still delete the sync record locally to allow re-syncing
        await this.deleteSyncResourceRecord(
          syncResource.id,
          tenantId,
          syncResource.provider,
          resourceType,
          resourceId,
          syncResource.externalId,
        );
        continue;
      }

      // Update status to 'unsyncing'
      await this.prisma.syncResource.update({
        where: { id: syncResource.id },
        data: { syncStatus: 'unsyncing' },
      });

      if (deleteFromProvider && syncResource.externalId) {
        try {
          // Delete from external provider
          await this.deleteFromProvider(
            syncResource.provider,
            this.connectionCredentials.read(connection),
            syncResource.targetType,
            syncResource.externalId,
          );
          deletedFromProvider = true;

          // Log success
          await this.integrationLogService.create(tenantId, {
            provider: syncResource.provider,
            resourceType,
            resourceId,
            level: 'info',
            message: `Unsynced from ${syncResource.targetType}`,
            payload: { externalId: syncResource.externalId, action: 'unsync' },
          });

          // Delete sync resource record after successful external deletion
          await this.deleteSyncResourceRecord(
            syncResource.id,
            tenantId,
            syncResource.provider,
            resourceType,
            resourceId,
            syncResource.externalId,
          );
        } catch (error) {
          const errorMessage = getErrorMessage(error);
          this.logger.error(
            `Failed to delete from ${syncResource.provider}: ${errorMessage}`,
          );

          // Log the error
          await this.integrationLogService.create(tenantId, {
            provider: syncResource.provider,
            resourceType,
            resourceId,
            level: 'warning',
            message: `Unsync from ${syncResource.targetType} failed: ${errorMessage}`,
            payload: {
              externalId: syncResource.externalId,
              action: 'unsync',
              error: errorMessage,
            },
          });

          // If the deletion is not supported (BadRequestException), revert status and re-throw
          if (error instanceof BadRequestException) {
            await this.prisma.syncResource.update({
              where: { id: syncResource.id },
              data: { syncStatus: 'failed', errorMessage },
            });
            throw error;
          }

          // For other errors (e.g., resource already deleted on provider), delete sync record locally
          await this.deleteSyncResourceRecord(
            syncResource.id,
            tenantId,
            syncResource.provider,
            resourceType,
            resourceId,
            syncResource.externalId,
          );
        }
      } else {
        // No external deletion requested or no external ID - delete sync record locally
        await this.deleteSyncResourceRecord(
          syncResource.id,
          tenantId,
          syncResource.provider,
          resourceType,
          resourceId,
          syncResource.externalId,
        );
      }
    }

    this.logger.log(`Unsync completed for ${resourceType} ${resourceId}`);

    return {
      success: true,
      message: `Unsynced ${resourceType} ${resourceId} from ${syncResources.length} target(s)`,
      syncResourceId: lastSyncResourceId,
      externalId: lastExternalId,
      deletedFromProvider,
    };
  }

  /**
   * Delete a sync resource record after successful unsync
   * This physically removes the record to allow re-syncing in the future
   */
  private async deleteSyncResourceRecord(
    syncResourceId: string,
    tenantId: string,
    provider: Provider,
    resourceType: string,
    resourceId: string,
    externalId: string | null,
  ): Promise<void> {
    // Physically delete the SyncResource record
    await this.prisma.syncResource.delete({
      where: { id: syncResourceId },
    });

    // Log the deletion for audit trail
    await this.integrationLogService.create(tenantId, {
      provider,
      resourceType,
      resourceId,
      level: 'info',
      message: 'Sync record deleted - resource can now be re-synced',
      payload: {
        syncResourceId,
        externalId,
        action: 'unsync_complete',
      },
    });
  }

  /**
   * Delete resource from external provider
   */
  private async deleteFromProvider(
    provider: Provider,
    credentials: Record<string, unknown>,
    targetType: string,
    externalId: string,
  ): Promise<void> {
    if (provider === 'shopify') {
      const shopifyCredentials: ShopifyCredentials = {
        shop_domain: credentials.shop_domain as string,
        access_token: credentials.access_token as string,
      };

      switch (targetType) {
        case 'metaobject':
          await this.shopifyApiService.deleteMetaobject(
            shopifyCredentials,
            externalId,
          );
          break;
        case 'collection':
          await this.shopifyApiService.deleteCollection(
            shopifyCredentials,
            externalId,
          );
          break;
        case 'product':
          await this.shopifyApiService.deleteProduct(
            shopifyCredentials,
            externalId,
          );
          break;
        case 'file':
          // Shopify files cannot be deleted via the Admin API in the same way.
          // Files are managed through Shopify's Files page. Users should manually delete
          // the file in Shopify admin, then unsync with deleteFromProvider=false.
          throw new BadRequestException(
            `Shopify files cannot be deleted via API. Please delete the file manually in Shopify admin, then unsync with "Delete from provider" unchecked.`,
          );
        default:
          throw new BadRequestException(
            `Delete not supported for Shopify ${targetType}. Try unchecking "Delete from provider" to clear the sync record only.`,
          );
      }
      return;
    }

    throw new BadRequestException(
      `Provider ${provider} not supported for unsync. Try unchecking "Delete from provider" to clear the sync record only.`,
    );
  }

  /**
   * Clear all SyncResource records for a given resource type without deleting from external systems
   *
   * Use this when you want to:
   * - Reset sync state for a resource type
   * - Re-sync resources from scratch
   * - Disconnect local tracking while keeping external data intact
   *
   * @param tenantId - Tenant ID
   * @param resourceType - Resource type to clear ('entity', 'node', 'service')
   * @param provider - Optional: filter by provider (e.g., 'shopify')
   * @returns Summary of cleared records
   */
  async clearSyncRecordsByType(
    tenantId: string,
    resourceType: 'entity' | 'node' | 'service',
    provider?: Provider,
  ): Promise<ClearSyncRecordsResult> {
    this.logger.log(
      `Clearing sync records for ${resourceType}${provider ? ` (provider: ${provider})` : ''} - keeping data in external systems`,
    );

    // Build where clause
    const whereClause: {
      tenantId: string;
      resourceType: string;
      provider?: Provider;
    } = {
      tenantId,
      resourceType,
    };

    if (provider) {
      whereClause.provider = provider;
    }

    // Count records before deletion
    const count = await this.prisma.syncResource.count({
      where: whereClause,
    });

    if (count === 0) {
      return {
        success: true,
        message: `No sync records found for ${resourceType}${provider ? ` (${provider})` : ''}`,
        cleared: 0,
        resourceType,
        provider,
      };
    }

    // Delete all matching sync records
    const deleteResult = await this.prisma.syncResource.deleteMany({
      where: whereClause,
    });

    // Log the bulk clear action
    await this.integrationLogService.create(tenantId, {
      // null = every provider; the logs API only accepts known providers or null
      provider: provider ?? null,
      resourceType,
      resourceId: 'bulk_clear',
      level: 'info',
      message: `Cleared ${deleteResult.count} sync record(s) - data kept in external system(s)`,
      payload: {
        action: 'clear_sync_records',
        count: deleteResult.count,
        provider,
      },
    });

    this.logger.log(
      `Cleared ${deleteResult.count} sync records for ${resourceType}${provider ? ` (${provider})` : ''}`,
    );

    return {
      success: true,
      message: `Cleared ${deleteResult.count} sync record(s) for ${resourceType}${provider ? ` (${provider})` : ''} - data kept in external system(s)`,
      cleared: deleteResult.count,
      resourceType,
      provider,
    };
  }
}
