import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type {
  MappingPreviewDto,
  MappingPreviewResult,
  SyncableResourceType,
} from '@app/shared';
import { SourceDataService } from '../source-data/source-data.service';
import { ProviderRegistry } from '../providers/provider.registry';
import { prepareSyncData } from '../sync-engine/prepare-sync-data';

interface RecordSummary {
  id: string;
  name: string;
}

/**
 * A mapping form's rows applied to one real record: the value each row would send,
 * built and transformed exactly as a sync does it (SourceDataService, the set's
 * prepare step, the provider adapter), without writing anything to the store or
 * the database. An image not in the store yet shows its URL instead of being uploaded.
 */
@Injectable()
export class MappingPreviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sourceData: SourceDataService,
    private readonly providerRegistry: ProviderRegistry,
  ) {}

  async preview(
    tenantId: string,
    dto: MappingPreviewDto,
  ): Promise<MappingPreviewResult> {
    const connection = await this.prisma.externalConnection.findFirst({
      where: { id: dto.connectionId, tenantId },
      select: { provider: true },
    });
    if (!connection) {
      throw new NotFoundException(`Connection ${dto.connectionId} not found`);
    }

    const [record, next] = await this.findRecords(
      tenantId,
      dto.resourceType,
      dto.search,
      dto.skip ?? 0,
    );
    if (!record) return { record: null, hasMore: false, fields: [] };

    const source = (await this.sourceData.load(
      tenantId,
      dto.resourceType,
      record.id,
    )) as unknown as Record<string, unknown>;
    const { data } = prepareSyncData(
      dto.resourceType,
      source,
      dto.nodeTypeFilter ?? [],
    );

    // A row without a source yet is not previewed; disabled rows are not synced
    const mappings = dto.fieldMappings
      .filter((fm) => fm.enabled && fm.internalField)
      .map((fm) => ({ ...fm, config: fm.config ?? undefined }));
    const results = await this.providerRegistry.previewRecord(
      connection.provider,
      data,
      mappings,
      tenantId,
    );
    return {
      record,
      hasMore: !!next,
      fields: results.map((result, index) => ({
        internalField: mappings[index].internalField,
        externalField: result.field,
        value: result.value,
        error: result.error,
        note: result.note,
      })),
    };
  }

  // The record at skip and whether one follows, by name (search: name contains it)
  private findRecords(
    tenantId: string,
    resourceType: SyncableResourceType,
    search: string | undefined,
    skip: number,
  ): Promise<RecordSummary[]> {
    const args = {
      where: {
        tenantId,
        ...(search && {
          name: { contains: search, mode: 'insensitive' as const },
        }),
      },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' as const }, { id: 'asc' as const }],
      skip,
      take: 2,
    };
    switch (resourceType) {
      case 'entity':
        return this.prisma.entity.findMany(args);
      case 'node':
        return this.prisma.node.findMany(args);
      case 'service':
        return this.prisma.service.findMany(args);
      case 'location':
        return this.prisma.shopLocation.findMany(args);
      case 'trade_in':
        // A trade-in entry is a device with a base price
        return this.prisma.entity.findMany({
          ...args,
          where: { ...args.where, tradeInBasePrices: { some: {} } },
        });
    }
  }
}
