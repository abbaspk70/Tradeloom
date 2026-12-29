import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  EventBusService,
  PrismaService,
  RecordIndex,
  found,
  getErrorMessage,
  pageArgs,
  toPage,
  apiError,
} from '@app/shared';
import type {
  BulkImportTradeInPricesDto,
  ImportRowError,
  NamedRecord,
  Paginated,
  SaveTradeInPricesDto,
  TradeInBasePriceResponse,
  TradeInPriceImportResult,
  TradeInPriceQuery,
} from '@app/shared';

const priceInclude = {
  entity: { select: { id: true, name: true, slug: true } },
  attributeValue: { select: { id: true, value: true, label: true } },
} satisfies Prisma.TradeInBasePriceInclude;
type PriceRow = Prisma.TradeInBasePriceGetPayload<{
  include: typeof priceInclude;
}>;

const toResponse = (row: PriceRow): TradeInBasePriceResponse => ({
  id: row.id,
  entity: row.entity,
  attributeValue: row.attributeValue,
  price: Number(row.price),
});

type StorageValue = { id: string; value: string; label: string };

/**
 * Why a device cannot be priced for these sizes (null: one price), or null when it
 * can: a device with storage sizes assigned is priced per assigned size, one without
 * gets one price.
 */
export function sizeProblem(
  deviceName: string,
  sizeIds: (string | null)[],
  assigned: Set<string>,
  labelOf: (sizeId: string) => string,
  attributeName: string,
): string | null {
  if (assigned.size === 0) {
    return sizeIds.some((id) => id !== null)
      ? `${deviceName} has no ${attributeName} values assigned: give it one price, or assign its values first (Entities → Attributes)`
      : null;
  }
  if (sizeIds.includes(null)) {
    return `${deviceName} has ${attributeName} values assigned: price each value`;
  }
  const unassigned = sizeIds.filter(
    (id): id is string => id !== null && !assigned.has(id),
  );
  return unassigned.length
    ? `${deviceName} has no ${unassigned.map(labelOf).join(', ')} assigned: assign it first (Entities → Attributes)`
    : null;
}

/**
 * Trade-in base prices: per device and value of the trade-in attribute (storage),
 * or one price for a device without sizes. Never both for one device.
 */
@Injectable()
export class TradeInPriceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  async find(
    tenantId: string,
    query: TradeInPriceQuery,
  ): Promise<Paginated<TradeInBasePriceResponse>> {
    const where: Prisma.TradeInBasePriceWhereInput = {
      tenantId,
      ...(query.entityId && { entityId: query.entityId }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.tradeInBasePrice.findMany({
        where,
        include: priceInclude,
        orderBy: [
          { entity: { name: 'asc' } },
          { entityId: 'asc' },
          { attributeValue: { position: 'desc' } },
          { id: 'asc' },
        ],
        ...pageArgs(query),
      }),
      this.prisma.tradeInBasePrice.count({ where }),
    ]);
    return toPage(rows.map(toResponse), total, query);
  }

  /** The attribute marked for trade-in and its values, or null when none is marked. */
  async storageValues(
    tenantId: string,
  ): Promise<{ name: string; values: StorageValue[] } | null> {
    const attribute = await this.prisma.entityAttribute.findFirst({
      where: { tenantId, isTradeinKey: true },
      select: {
        name: true,
        // The screens' order: highest position first
        values: {
          select: { id: true, value: true, label: true },
          orderBy: { position: 'desc' },
        },
      },
    });
    return attribute;
  }

  /**
   * The storage sizes assigned to each device (its values of the trade-in attribute):
   * the only sizes it can be priced for. A device without any has one price.
   */
  private async assignedSizes(
    tenantId: string,
    entityId?: string,
  ): Promise<Map<string, Set<string>>> {
    const links = await this.prisma.entityAttributeValue.findMany({
      where: {
        tenantId,
        ...(entityId && { entityId }),
        attributeValue: { attribute: { isTradeinKey: true } },
      },
      select: { entityId: true, attributeValueId: true },
    });
    const sizes = new Map<string, Set<string>>();
    for (const link of links) {
      const ofEntity = sizes.get(link.entityId) ?? new Set();
      ofEntity.add(link.attributeValueId);
      sizes.set(link.entityId, ofEntity);
    }
    return sizes;
  }

  /**
   * Why this list cannot be the device's prices (none: it can): sizes listed twice,
   * a one price mixed with sizes, sizes of no trade-in attribute or not assigned to
   * the device. Also checks drafted lists before they are stored.
   */
  async problems(
    tenantId: string,
    entity: { id: string; name: string },
    prices: SaveTradeInPricesDto['prices'],
  ): Promise<string[]> {
    const entityId = entity.id;
    const valueIds = prices.map((p) => p.attributeValueId);
    const problems: string[] = [];
    if (new Set(valueIds).size !== valueIds.length) {
      problems.push('a value of the trade-in price attribute is listed twice');
    }
    if (valueIds.includes(null) && valueIds.length > 1) {
      problems.push('a price without a value must be the only one');
    }
    const named = valueIds.filter((id): id is string => id !== null);
    const storage = await this.storageValues(tenantId);
    if (named.length) {
      if (!storage) {
        problems.push('no attribute is marked as the trade-in price attribute');
      } else {
        const ofAttribute = new Set(storage.values.map((v) => v.id));
        if (named.some((id) => !ofAttribute.has(id))) {
          problems.push(`a size is not a value of "${storage.name}"`);
        }
      }
    }
    const assigned =
      (await this.assignedSizes(tenantId, entityId)).get(entityId) ?? new Set();
    const problem = sizeProblem(
      entity.name,
      valueIds,
      assigned,
      (id) => storage?.values.find((v) => v.id === id)?.label ?? id,
      storage?.name ?? 'trade-in price attribute',
    );
    if (problem) problems.push(problem);
    return problems;
  }

  /** Replaces the entity's prices with the request's list. */
  async save(
    tenantId: string,
    entityId: string,
    dto: SaveTradeInPricesDto,
  ): Promise<TradeInBasePriceResponse[]> {
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
      select: { id: true, name: true },
    });
    if (!entity) throw new NotFoundException(apiError('entityNotFound'));
    const problems = await this.problems(tenantId, entity, dto.prices);
    if (problems.length) throw new BadRequestException(problems.join('; '));

    await this.prisma.$transaction(async (tx) => {
      await tx.tradeInBasePrice.deleteMany({ where: { tenantId, entityId } });
      await tx.tradeInBasePrice.createMany({
        data: dto.prices.map((p) => ({
          tenantId,
          entityId,
          attributeValueId: p.attributeValueId,
          price: p.price,
        })),
      });
    });
    // The store's trade-in entry follows (created, changed, or removed without prices)
    await this.eventBus.resyncTradeIns(
      tenantId,
      [entityId],
      `trade_in_prices:${entityId}`,
    );
    // A device has at most TRADE_IN_PRICES_PER_ENTITY_MAX (50) rows
    const page = await this.find(tenantId, { entityId, page: 1, limit: 100 });
    return page.data;
  }

  /**
   * CSV rows in file order: each sets (or, with an empty price, removes) one device's
   * price for one size. A row's problem is its error; the other rows are still saved.
   */
  async import(
    tenantId: string,
    dto: BulkImportTradeInPricesDto,
  ): Promise<TradeInPriceImportResult> {
    // Every row may name any entity: the index holds the tenant's, never capped
    const [entities, storage, existing, assigned] = await Promise.all([
      this.prisma.entity.findMany({
        where: { tenantId },
        select: { id: true, name: true, slug: true },
      }),
      this.storageValues(tenantId),
      this.prisma.tradeInBasePrice.findMany({
        where: { tenantId },
        select: { entityId: true, attributeValueId: true },
      }),
      this.assignedSizes(tenantId),
    ]);
    const entityIndex = new RecordIndex<NamedRecord>(
      entities.map((e) => ({ id: e.id, name: e.name, handle: e.slug })),
    );
    const sizes = new Map<string, StorageValue>();
    for (const value of storage?.values ?? []) {
      sizes.set(value.value.toLowerCase(), value);
      sizes.set(value.label.toLowerCase(), value);
    }
    // Sizes priced per device, kept up to date as rows are written
    const priced = new Map<string, Set<string | null>>();
    for (const row of existing) {
      const set = priced.get(row.entityId) ?? new Set();
      set.add(row.attributeValueId);
      priced.set(row.entityId, set);
    }

    const result: TradeInPriceImportResult = {
      saved: 0,
      removed: 0,
      errors: [],
    };
    // Devices whose prices the import wrote: their trade-in entries are re-synced
    const changed = new Set<string>();
    for (const [index, row] of dto.rows.entries()) {
      try {
        const entity = found(
          entityIndex.find(row.entity),
          row.entity,
          'Entity',
          'slug',
        );
        if (typeof entity === 'string') throw new Error(entity);
        const size = this.sizeOf(row.storage, sizes, storage?.name);
        // Removing a price is always allowed, even for a size no longer assigned
        if (row.price !== null) {
          const problem = sizeProblem(
            entity.name,
            [size],
            assigned.get(entity.id) ?? new Set(),
            (id) => storage?.values.find((v) => v.id === id)?.label ?? id,
            storage?.name ?? 'trade-in price attribute',
          );
          if (problem) throw new Error(problem);
        }
        const sizesOfEntity = priced.get(entity.id) ?? new Set();
        priced.set(entity.id, sizesOfEntity);

        const where = {
          tenantId,
          entityId: entity.id,
          attributeValueId: size,
        };
        if (row.price === null) {
          const { count } = await this.prisma.tradeInBasePrice.deleteMany({
            where,
          });
          sizesOfEntity.delete(size);
          result.removed += count;
          if (count) changed.add(entity.id);
          continue;
        }
        const others = [...sizesOfEntity].filter((s) => s !== size);
        if (others.length && (size === null || others.includes(null))) {
          throw new Error(
            size === null
              ? `${entity.name} has prices per size; give the row a size`
              : `${entity.name} has one price without size; clear it first`,
          );
        }
        const { count } = await this.prisma.tradeInBasePrice.updateMany({
          where,
          data: { price: row.price },
        });
        if (!count) {
          await this.prisma.tradeInBasePrice.create({
            data: { ...where, price: row.price },
          });
        }
        sizesOfEntity.add(size);
        result.saved++;
        changed.add(entity.id);
      } catch (error) {
        const failure: ImportRowError = {
          row: index + 1,
          error: getErrorMessage(error),
        };
        result.errors.push(failure);
      }
    }
    await this.eventBus.resyncTradeIns(
      tenantId,
      [...changed],
      'trade_in_prices:import',
    );
    return result;
  }

  /** The storage value a cell names (value or label), null for an empty cell. */
  private sizeOf(
    cell: string,
    sizes: Map<string, StorageValue>,
    attributeName: string | undefined,
  ): string | null {
    const text = cell.trim();
    if (!text) return null;
    if (!attributeName) {
      throw new Error('No attribute is marked as the trade-in price attribute');
    }
    const value = sizes.get(text.toLowerCase());
    if (!value)
      throw new Error(`"${text}" is not a value of "${attributeName}"`);
    return value.id;
  }
}
