import { Injectable, Logger } from '@nestjs/common';
import { SyncEvent } from '@app/shared';
import { getErrorMessage, PrismaService } from '@app/shared';
import { IntegrationLogService } from '../logs/integration-log.service';
import type { ShopifyCredentials } from '../providers/shopify/shopify-api.service';
import { ShopifySyncTarget } from '../providers/shopify/shopify-sync-target';
import { DeletedPageRedirectService } from './deleted-page-redirect.service';
import type { Provider } from '@app/shared';

/**
 * A deleted resource: removes its provider objects for each mapping set and its
 * SyncResources. A rejected delete is kept as delete_failed for Manual Unsync. A
 * deleted repair's page URL then redirects to its device's page.
 */
@Injectable()
export class SyncDeleteService {
  private readonly logger = new Logger(SyncDeleteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly integrationLogService: IntegrationLogService,
    private readonly shopifySyncTarget: ShopifySyncTarget,
    private readonly deletedPageRedirect: DeletedPageRedirectService,
  ) {}

  /**
   * Handle delete sync - marks resource as deleted in external system
   */
  async handleDeleteSync(
    event: SyncEvent,
    connection: { id: string; provider: Provider; credentials: unknown },
    mappingSets: Array<{
      id: string;
      targetType: string;
      targetSubtype: string | null;
    }>,
  ): Promise<void> {
    for (const mappingSet of mappingSets) {
      // Find existing sync resource
      const syncResource = await this.prisma.syncResource.findFirst({
        where: {
          tenantId: event.tenantId,
          provider: connection.provider,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          targetType: mappingSet.targetType,
        },
      });

      if (!syncResource) {
        // No sync resource found, nothing to delete
        continue;
      }

      const externalId = syncResource.externalId;

      if (externalId) {
        try {
          // Call provider API to delete the resource
          await this.deleteFromProviderApi(
            connection.provider,
            connection.credentials,
            mappingSet.targetType,
            externalId,
          );

          // Log success
          await this.integrationLogService.create(event.tenantId, {
            provider: connection.provider,
            resourceType: event.resourceType,
            resourceId: event.resourceId,
            level: 'info',
            message: `Deleted from ${mappingSet.targetType}`,
            payload: { externalId },
          });
          if (
            connection.provider === 'shopify' &&
            mappingSet.targetType === 'metaobject'
          ) {
            await this.deletedPageRedirect.redirectDeletedRepair(
              event,
              connection.credentials as ShopifyCredentials,
              {
                targetSubtype: mappingSet.targetSubtype,
                externalHandle: syncResource.externalHandle,
              },
            );
          }
        } catch (error) {
          // Keep the record: without it nothing could delete the provider's copy
          // later. Manual Unsync retries it, or clears it if the copy is already gone.
          const errorMessage = getErrorMessage(error);
          await this.prisma.syncResource.update({
            where: { id: syncResource.id },
            data: { syncStatus: 'delete_failed', errorMessage },
          });
          await this.integrationLogService.create(event.tenantId, {
            provider: connection.provider,
            resourceType: event.resourceType,
            resourceId: event.resourceId,
            level: 'warning',
            message: `Delete from ${mappingSet.targetType} failed: ${errorMessage}. Retry it from Manual Unsync.`,
            payload: { externalId },
          });
          continue;
        }
      }

      // The provider's copy is gone (or never existed): drop the record so a
      // recreated resource can sync again
      await this.prisma.syncResource.delete({
        where: { id: syncResource.id },
      });

      // Log the sync record deletion
      await this.integrationLogService.create(event.tenantId, {
        provider: connection.provider,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        level: 'info',
        message: `Sync record deleted for ${mappingSet.targetType}`,
        payload: { syncResourceId: syncResource.id, externalId },
      });
    }
  }

  /**
   * Delete a resource from the provider's API
   */
  private async deleteFromProviderApi(
    provider: Provider,
    credentials: unknown,
    targetType: string,
    externalId: string,
  ): Promise<void> {
    if (provider === 'shopify') {
      await this.shopifySyncTarget.deleteFromShopify(
        credentials as ShopifyCredentials,
        targetType,
        externalId,
      );
      return;
    }

    this.logger.log(
      `Delete from ${provider}/${targetType} not yet implemented`,
    );
  }
}
