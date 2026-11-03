import { Injectable } from '@nestjs/common';
import { getErrorMessage, PrismaService } from '@app/shared';
import type { SyncEvent } from '@app/shared';
import { IntegrationLogService } from '../logs/integration-log.service';
import { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import type { ShopifyCredentials } from '../providers/shopify/shopify-api.service';

/**
 * A deleted repair's store page: its old URL leads to its device's repair page instead
 * of a 404 (docs/design/service-model.md, G11). The delete already happened, so a
 * failure is logged for the Logs tab, not thrown.
 */
@Injectable()
export class DeletedPageRedirectService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shopifyApi: ShopifyApiService,
    private readonly integrationLogService: IntegrationLogService,
  ) {}

  async redirectDeletedRepair(
    event: SyncEvent,
    credentials: ShopifyCredentials,
    // The repair's page as it was: its mapping set's metaobject type and its handle
    deleted: { targetSubtype: string | null; externalHandle: string | null },
  ): Promise<void> {
    if (event.resourceType !== 'service') return;
    const entityId = event.previous?.entityId;
    if (!entityId || !deleted.targetSubtype || !deleted.externalHandle) return;

    const log = (level: 'info' | 'warning', message: string) =>
      this.integrationLogService.create(event.tenantId, {
        provider: 'shopify',
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        level,
        message,
      });
    try {
      const prefix = await this.shopifyApi.getMetaobjectPagePrefix(
        credentials,
        deleted.targetSubtype,
      );
      // A metaobject without an online store page has no URL to keep
      if (!prefix) return;
      const path = `/pages/${prefix}/${deleted.externalHandle}`;
      const target = await this.devicePage(
        event.tenantId,
        entityId,
        credentials,
      );
      if (!target) {
        await log('info', `${path} not redirected: its device has no page`);
        return;
      }
      await this.shopifyApi.saveUrlRedirect(credentials, path, target);
      await log('info', `Redirected ${path} to ${target}`);
    } catch (error) {
      await log(
        'warning',
        `The deleted page's URL was not redirected: ${getErrorMessage(error)}`,
      );
    }
  }

  /**
   * The URL of the device's page that lists its repairs: a node of the device, synced
   * by a mapping set that sends `entity.services` (on phoneneed.se the service node's
   * category page).
   */
  private async devicePage(
    tenantId: string,
    entityId: string,
    credentials: ShopifyCredentials,
  ): Promise<string | null> {
    const listingSets = await this.prisma.mappingSet.findMany({
      where: {
        tenantId,
        provider: 'shopify',
        resourceType: 'node',
        isActive: true,
        fieldMappings: {
          some: {
            enabled: true,
            internalField: { startsWith: 'entity.services' },
          },
        },
      },
      select: { targetType: true, targetSubtype: true, nodeTypeFilter: true },
    });
    for (const set of listingSets) {
      const nodes = await this.prisma.node.findMany({
        where: {
          tenantId,
          entityId,
          ...(set.nodeTypeFilter.length > 0 && {
            nodeType: { key: { in: set.nodeTypeFilter } },
          }),
        },
        select: { id: true },
      });
      const page = await this.prisma.syncResource.findFirst({
        where: {
          tenantId,
          provider: 'shopify',
          resourceType: 'node',
          resourceId: { in: nodes.map((node) => node.id) },
          targetType: set.targetType,
          syncStatus: 'synced',
          externalHandle: { not: null },
        },
        select: { externalHandle: true },
      });
      if (!page?.externalHandle) continue;
      if (set.targetType === 'collection') {
        return `/collections/${page.externalHandle}`;
      }
      const prefix =
        set.targetType === 'metaobject' && set.targetSubtype
          ? await this.shopifyApi.getMetaobjectPagePrefix(
              credentials,
              set.targetSubtype,
            )
          : null;
      if (prefix) return `/pages/${prefix}/${page.externalHandle}`;
    }
    return null;
  }
}
