import { Injectable, Logger } from '@nestjs/common';
import { capped, MAX_LIST_RESULTS, PrismaService } from '@app/shared';
import type { TemplateCheck } from '@app/shared';
import { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import { ActiveShopifyConnection } from './active-shopify-connection';
import {
  templateConfigKey,
  templateMismatches,
  type EntryRecord,
  type SyncedEntry,
} from './template-check';

const RESOURCE_TYPES = ['entity', 'node', 'service'] as const;
const TARGET_TYPES = ['metaobject', 'collection'] as const;

/**
 * Which store entries have another template than their type's sync target config
 * names: a sync sets the suffix only when the config names one and never clears it,
 * so a removed row or a record moved to another type leaves entries on an old
 * template. Reads Tradeloom and the store; writes nothing.
 */
@Injectable()
export class TemplateCheckService {
  private readonly logger = new Logger(TemplateCheckService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly shopifyApi: ShopifyApiService,
    private readonly shopifyConnection: ActiveShopifyConnection,
  ) {}

  async report(tenantId: string, connectionId: string): Promise<TemplateCheck> {
    const credentials = await this.shopifyConnection.forConnection(
      tenantId,
      connectionId,
    );
    const entries = await this.syncedEntries(tenantId);
    const [records, suffixByConfig, storeTemplates] = await Promise.all([
      this.records(tenantId, entries),
      this.configs(tenantId),
      this.shopifyApi.templateSuffixes(
        credentials,
        entries.map((entry) => entry.externalId),
      ),
    ]);
    const result = templateMismatches(
      entries,
      (entry) => records.get(`${entry.resourceType}:${entry.resourceId}`),
      suffixByConfig,
      storeTemplates,
    );
    this.logger.log({
      event: 'template_check',
      tenantId,
      checked: result.checked,
      mismatches: result.mismatches.length,
      notInStore: result.notInStore,
    });
    return {
      ...result,
      mismatches: capped(
        result.mismatches.slice(0, MAX_LIST_RESULTS),
        'templateCheck.report',
      ),
    };
  }

  // Every synced entity, page and service entry (whole: a check must not miss any)
  private async syncedEntries(tenantId: string): Promise<SyncedEntry[]> {
    const rows = await this.prisma.syncResource.findMany({
      where: {
        tenantId,
        provider: 'shopify',
        resourceType: { in: [...RESOURCE_TYPES] },
        targetType: { in: [...TARGET_TYPES] },
        externalId: { not: null },
      },
      select: {
        resourceType: true,
        resourceId: true,
        targetType: true,
        externalId: true,
        externalHandle: true,
      },
      orderBy: [{ resourceType: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      ...row,
      resourceType: row.resourceType as SyncedEntry['resourceType'],
      targetType: row.targetType as SyncedEntry['targetType'],
      externalId: row.externalId ?? '',
    }));
  }

  // Each entry's record: its name and type key, as getResourceTypeKey reads them
  private async records(
    tenantId: string,
    entries: SyncedEntry[],
  ): Promise<Map<string, EntryRecord>> {
    const idsOf = (type: SyncedEntry['resourceType']) => [
      ...new Set(
        entries.filter((e) => e.resourceType === type).map((e) => e.resourceId),
      ),
    ];
    const [entities, nodes, services] = await Promise.all([
      this.prisma.entity.findMany({
        where: { tenantId, id: { in: idsOf('entity') } },
        select: { id: true, name: true, entityType: { select: { key: true } } },
      }),
      this.prisma.node.findMany({
        where: { tenantId, id: { in: idsOf('node') } },
        select: { id: true, name: true, nodeType: { select: { key: true } } },
      }),
      this.prisma.service.findMany({
        where: { tenantId, id: { in: idsOf('service') } },
        select: {
          id: true,
          name: true,
          serviceTemplate: { select: { key: true } },
        },
      }),
    ]);
    return new Map<string, EntryRecord>([
      ...entities.map(
        (row) =>
          [
            `entity:${row.id}`,
            { name: row.name, typeKey: row.entityType?.key ?? null },
          ] as const,
      ),
      ...nodes.map(
        (row) =>
          [
            `node:${row.id}`,
            { name: row.name, typeKey: row.nodeType?.key ?? null },
          ] as const,
      ),
      ...services.map(
        (row) =>
          [
            `service:${row.id}`,
            { name: row.name, typeKey: row.serviceTemplate?.key ?? null },
          ] as const,
      ),
    ]);
  }

  private async configs(tenantId: string): Promise<Map<string, string | null>> {
    const rows = await this.prisma.syncTargetConfig.findMany({
      where: { tenantId, provider: 'shopify' },
      select: {
        resourceType: true,
        resourceTypeKey: true,
        targetType: true,
        templateSuffix: true,
      },
    });
    return new Map(
      rows.map((row) => [
        templateConfigKey(
          row.resourceType,
          row.resourceTypeKey,
          row.targetType,
        ),
        // An empty suffix sends none, like a missing one
        row.templateSuffix || null,
      ]),
    );
  }
}
