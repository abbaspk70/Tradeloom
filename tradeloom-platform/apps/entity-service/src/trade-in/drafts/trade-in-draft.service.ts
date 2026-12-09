import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  TradeInDraftInputSchema,
  TradeInPriceListSchema,
  applyDraftsInOrder,
  pageArgs,
  toPage,
} from '@app/shared';
import type {
  ApproveTradeInChangeSetDto,
  CreateTradeInDraftsDto,
  DraftOutcome,
  TradeInChangeSetQuery,
  TradeInDraftInput,
  TradeInPriceList,
} from '@app/shared';
import { TradeInPriceService } from '../trade-in-price.service';
import { ancestorsOf, pathFrom } from '../../entity-drafts/entity-draft-lookup';
import { priceRows, priceWarnings, samePrices } from './trade-in-price-diff';

/** Pending change sets older than this are rejected (as the other sets are) */
const PENDING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Who drafted: the token's user, and the token when drafted through one */
export interface Drafter {
  userId: string;
  apiTokenId: string | null;
}

/**
 * Trade-in price drafts (docs/design/content-agent.md, design 2d): a device's whole
 * new price list that an API client proposes and an admin approves. Approving saves
 * through the Trade-in screen's own save (TradeInPriceService.save: its checks, the
 * store's trade-in entry re-synced). A device whose prices changed after drafting is
 * skipped as stale.
 */
@Injectable()
export class TradeInDraftService {
  private readonly logger = new Logger(TradeInDraftService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly prices: TradeInPriceService,
  ) {}

  async create(
    tenantId: string,
    drafter: Drafter,
    dto: CreateTradeInDraftsDto,
  ) {
    const set = dto.changeSetId
      ? await this.pendingSet(tenantId, dto.changeSetId)
      : null;
    const checked = await this.check(tenantId, dto.drafts);

    const existing = set
      ? await this.prisma.tradeInDraft.findMany({
          where: { changeSetId: set.id, tenantId },
          select: { id: true, targetId: true },
          orderBy: { position: 'asc' },
        })
      : [];
    // A draft for a device the set has replaces it (in its place)
    const existingByDevice = new Map(
      existing.map((row) => [row.targetId, row]),
    );
    const replacing = checked.map(
      (draft) => existingByDevice.get(draft.input.entityId) ?? null,
    );

    const changeSetId = await this.prisma.$transaction(async (tx) => {
      const target = set
        ? await tx.tradeInChangeSet.update({
            where: { id: set.id },
            data: {
              ...(dto.title && { title: dto.title }),
              ...(dto.summary && { summary: dto.summary }),
              // An approval of the set as it was before is refused
              updatedAt: new Date(),
            },
          })
        : await tx.tradeInChangeSet.create({
            data: {
              tenantId,
              title: dto.title ?? '',
              summary: dto.summary ?? '',
              createdByUserId: drafter.userId,
              createdByApiTokenId: drafter.apiTokenId,
            },
          });
      await Promise.all(
        checked.flatMap((draft, index) => {
          const row = replacing[index];
          return row
            ? [
                tx.tradeInDraft.update({
                  where: { id: row.id },
                  data: {
                    payload: draft.input,
                    before: draft.before,
                    warnings: draft.warnings,
                  },
                }),
              ]
            : [];
        }),
      );
      await tx.tradeInDraft.createMany({
        data: checked
          .filter((_, index) => !replacing[index])
          .map((draft, index) => ({
            tenantId,
            changeSetId: target.id,
            position: existing.length + index,
            action: draft.input.action,
            targetId: draft.input.entityId,
            before: draft.before,
            payload: draft.input,
            warnings: draft.warnings,
          })),
      });
      return target.id;
    });
    this.logger.log({
      event: 'trade_in_drafts_created',
      tenantId,
      changeSetId,
      count: checked.length,
      replaced: replacing.filter(Boolean).length,
      apiTokenId: drafter.apiTokenId,
    });
    return this.findOne(tenantId, changeSetId);
  }

  /**
   * Every draft checked as the Trade-in screen's save would check it; any problem
   * refuses the whole request (400). Each gets its device's prices now and warnings.
   */
  private async check(tenantId: string, drafts: TradeInDraftInput[]) {
    const ids = drafts.map((draft) => draft.entityId);
    const [entities, current, storage] = await Promise.all([
      this.prisma.entity.findMany({
        where: { tenantId, id: { in: ids } },
        select: { id: true, name: true },
      }),
      this.currentPrices(tenantId, ids),
      this.prices.storageValues(tenantId),
    ]);
    const entityById = new Map(entities.map((entity) => [entity.id, entity]));
    const errors: string[] = [];
    const seen = new Set<string>();
    const checked: {
      input: TradeInDraftInput;
      before: TradeInPriceList;
      warnings: string[];
    }[] = [];
    for (const [index, input] of drafts.entries()) {
      const entity = entityById.get(input.entityId);
      if (!entity) {
        errors.push(`drafts[${index}]: entity ${input.entityId} not found`);
        continue;
      }
      if (seen.has(entity.id)) {
        errors.push(`drafts[${index}]: ${entity.name} is drafted twice`);
        continue;
      }
      seen.add(entity.id);
      const problems = await this.prices.problems(
        tenantId,
        entity,
        input.prices,
      );
      for (const problem of problems)
        errors.push(`drafts[${index}]: ${problem}`);
      const before = current.get(entity.id) ?? [];
      const rows = priceRows(before, input.prices, storage?.values ?? []);
      checked.push({ input, before, warnings: priceWarnings(rows) });
    }
    if (errors.length > 0) throw new BadRequestException(errors);
    return checked;
  }

  async findPage(tenantId: string, query: TradeInChangeSetQuery) {
    await this.rejectOld(tenantId);
    const where: Prisma.TradeInChangeSetWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
    };
    const [sets, total] = await this.prisma.$transaction([
      this.prisma.tradeInChangeSet.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        include: { _count: { select: { drafts: true } } },
        ...pageArgs(query),
      }),
      this.prisma.tradeInChangeSet.count({ where }),
    ]);
    return toPage(
      sets.map(({ _count, ...set }) => ({ ...set, draftCount: _count.drafts })),
      total,
      query,
    );
  }

  async findOne(tenantId: string, id: string) {
    const set = await this.prisma.tradeInChangeSet.findFirst({
      where: { id, tenantId },
      include: { drafts: { orderBy: { position: 'asc' } } },
    });
    if (!set) throw new NotFoundException('Change set not found');
    const drafts = set.drafts.map((draft) => ({
      ...draft,
      before: TradeInPriceListSchema.parse(draft.before),
      payload: payloadOf(draft),
    }));
    const ids = drafts.map((draft) => draft.payload.entityId);
    const [ancestors, current, storage] = await Promise.all([
      ancestorsOf(this.prisma, tenantId, ids),
      this.currentPrices(tenantId, ids),
      this.prices.storageValues(tenantId),
    ]);
    return {
      ...set,
      drafts: drafts.map((draft) => {
        const entityId = draft.payload.entityId;
        const path = pathFrom(ancestors, entityId);
        return {
          ...draft,
          view: {
            entityName: path.at(-1) ?? 'Deleted entity',
            parentPath: path.slice(0, -1),
            attributeName: storage?.name ?? null,
            rows: priceRows(
              draft.before,
              draft.payload.prices,
              storage?.values ?? [],
            ),
            changedSince:
              draft.status === 'pending' &&
              !samePrices(draft.before, current.get(entityId) ?? []),
          },
        };
      }),
    };
  }

  async reject(tenantId: string, id: string, userId: string) {
    const { count } = await this.prisma.tradeInChangeSet.updateMany({
      where: { id, tenantId, status: 'pending' },
      data: {
        status: 'rejected',
        decidedByUserId: userId,
        decidedAt: new Date(),
      },
    });
    if (count === 0) await this.refuseNotPending(tenantId, id);
    this.logger.log({
      event: 'trade_in_change_set_rejected',
      tenantId,
      changeSetId: id,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * Saves the set's price lists in order through the Trade-in screen's save. A device
   * whose prices changed after drafting is skipped (stale); a failure stops the set,
   * devices saved before it stay saved.
   */
  async approve(
    tenantId: string,
    id: string,
    userId: string,
    dto: ApproveTradeInChangeSetDto,
  ) {
    // Claimed once, and only as the approver saw it
    const { count } = await this.prisma.tradeInChangeSet.updateMany({
      where: {
        id,
        tenantId,
        status: 'pending',
        updatedAt: new Date(dto.seenUpdatedAt),
      },
      data: {
        status: 'applying',
        decidedByUserId: userId,
        decidedAt: new Date(),
      },
    });
    if (count === 0) await this.refuseNotPending(tenantId, id);
    if (dto.excludeDraftIds.length > 0) {
      await this.prisma.tradeInDraft.updateMany({
        where: { changeSetId: id, tenantId, id: { in: dto.excludeDraftIds } },
        data: { status: 'excluded' },
      });
    }

    const drafts = await this.prisma.tradeInDraft.findMany({
      where: { changeSetId: id, tenantId, status: 'pending' },
      orderBy: { position: 'asc' },
    });
    const failure = await applyDraftsInOrder(
      drafts,
      (draft) => this.savePrices(tenantId, draft),
      async (draft, outcome) => {
        await this.prisma.tradeInDraft.update({
          where: { id: draft.id },
          data:
            outcome.status === 'failed'
              ? { status: 'failed', error: outcome.error }
              : {
                  status: outcome.status,
                  error: outcome.error ?? null,
                  appliedAt: new Date(),
                },
        });
      },
      this.logger,
    );

    await this.prisma.tradeInChangeSet.update({
      where: { id },
      data: failure
        ? { status: 'failed', error: failure }
        : { status: 'applied' },
    });
    this.logger.log({
      event: 'trade_in_change_set_applied',
      tenantId,
      changeSetId: id,
      drafts: drafts.length,
      failed: failure !== null,
    });
    return this.findOne(tenantId, id);
  }

  private async savePrices(
    tenantId: string,
    draft: { before: Prisma.JsonValue; payload: Prisma.JsonValue },
  ): Promise<DraftOutcome> {
    const { entityId, prices } = payloadOf(draft);
    const now = (await this.currentPrices(tenantId, [entityId])).get(entityId);
    if (!samePrices(TradeInPriceListSchema.parse(draft.before), now ?? [])) {
      return {
        status: 'stale',
        error: 'The device’s trade-in prices changed after drafting',
      };
    }
    await this.prices.save(tenantId, entityId, { prices });
    return { status: 'applied' };
  }

  /** The devices' prices now, as price lists (a device without prices is absent) */
  private async currentPrices(
    tenantId: string,
    entityIds: string[],
  ): Promise<Map<string, TradeInPriceList>> {
    const rows = await this.prisma.tradeInBasePrice.findMany({
      where: { tenantId, entityId: { in: entityIds } },
      select: { entityId: true, attributeValueId: true, price: true },
    });
    const lists = new Map<string, TradeInPriceList>();
    for (const row of rows) {
      const list = lists.get(row.entityId) ?? [];
      list.push({
        attributeValueId: row.attributeValueId,
        price: Number(row.price),
      });
      lists.set(row.entityId, list);
    }
    return lists;
  }

  private async pendingSet(tenantId: string, id: string) {
    const set = await this.prisma.tradeInChangeSet.findFirst({
      where: { id, tenantId },
    });
    if (!set) throw new NotFoundException('Change set not found');
    if (set.status !== 'pending') {
      throw new ConflictException(
        `The change set is ${set.status}; start a new one`,
      );
    }
    return set;
  }

  private async refuseNotPending(tenantId: string, id: string): Promise<never> {
    const set = await this.prisma.tradeInChangeSet.findFirst({
      where: { id, tenantId },
      select: { status: true },
    });
    if (!set) throw new NotFoundException('Change set not found');
    if (set.status === 'pending') {
      throw new ConflictException(
        'Drafts were added to or replaced in this change set after you opened it; look at it again',
      );
    }
    throw new ConflictException(`The change set is ${set.status}`);
  }

  private async rejectOld(tenantId: string): Promise<void> {
    const { count } = await this.prisma.tradeInChangeSet.updateMany({
      where: {
        tenantId,
        status: 'pending',
        createdAt: { lt: new Date(Date.now() - PENDING_DAYS * DAY_MS) },
      },
      data: { status: 'rejected', decidedAt: new Date() },
    });
    if (count > 0) {
      this.logger.log({
        event: 'trade_in_change_sets_expired',
        tenantId,
        count,
      });
    }
  }
}

/** A stored payload, parsed again: it was validated with this schema when drafted. */
function payloadOf(draft: { payload: Prisma.JsonValue }): TradeInDraftInput {
  return TradeInDraftInputSchema.parse(draft.payload);
}
