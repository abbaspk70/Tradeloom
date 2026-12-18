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
  TRADE_IN_PAGE_TEXT_FIELDS,
  TradeInDraftInputSchema,
  TradeInOwnTextsSchema,
  TradeInPriceListSchema,
  TradeInTemplateTextsSchema,
  applyDraftsInOrder,
  pageArgs,
  toPage,
  tradeInDeviceIds,
  tradeInDraftTarget,
} from '@app/shared';
import type {
  ApproveTradeInChangeSetDto,
  CreateTradeInDraftsDto,
  DraftOutcome,
  SetTradeInPageTemplatesDraft,
  SetTradeInPageTextDraft,
  SetTradeInPricesDraft,
  TradeInChangeSetQuery,
  TradeInDraftInput,
  TradeInOwnTexts,
  TradeInPriceList,
  TradeInTemplateTexts,
} from '@app/shared';
import { TradeInPriceService } from '../trade-in-price.service';
import { TradeInPageService } from '../trade-in-page.service';
import { ancestorsOf, pathFrom } from '../../entity-drafts/entity-draft-lookup';
import { priceRows, priceWarnings, samePrices } from './trade-in-price-diff';
import {
  TEMPLATE_TEXT_FIELDS,
  pageTextWarnings,
  sameOwnTexts,
  sameTemplates,
  templateWarnings,
  textRows,
} from './trade-in-page-diff';

/** Pending change sets older than this are rejected (as the other sets are) */
const PENDING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A device without texts of its own: the templates apply */
const NO_OWN_TEXTS: TradeInOwnTexts = {
  description: null,
  seoTitle: null,
  seoDescription: null,
};

/** A draft's set key: one draft per action and target */
const draftKey = (action: string, target: string) => `${action}:${target}`;

/** Who drafted: the token's user, and the token when drafted through one */
export interface Drafter {
  userId: string;
  apiTokenId: string | null;
}

/**
 * Trade-in drafts (docs/design/content-agent.md, designs 2d and 2e) that an API client
 * proposes and an admin approves: a device's whole new price list, a device's own page
 * texts, or the shared page templates and FAQ. Approving saves through the Trade-in
 * screen's own saves (TradeInPriceService.save, TradeInPageService.savePage /
 * saveTemplates: their checks, the store's trade-in entries re-synced). A draft whose
 * prices or texts changed after drafting is skipped as stale.
 */
@Injectable()
export class TradeInDraftService {
  private readonly logger = new Logger(TradeInDraftService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly prices: TradeInPriceService,
    private readonly pages: TradeInPageService,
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
          select: { id: true, action: true, targetId: true },
          orderBy: { position: 'asc' },
        })
      : [];
    // A draft for a target the set has (same action) replaces it (in its place)
    const existingByKey = new Map(
      existing.map((row) => [draftKey(row.action, row.targetId), row]),
    );
    const replacing = checked.map(
      (draft) =>
        existingByKey.get(draftKey(draft.input.action, draft.target)) ?? null,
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
            targetId: draft.target,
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
   * Every draft checked as the Trade-in screen's saves would check it; any problem
   * refuses the whole request (400). Each gets what it changes as it is now (`before`)
   * and warnings.
   */
  private async check(tenantId: string, drafts: TradeInDraftInput[]) {
    const ids = [...new Set(drafts.flatMap(deviceIdOf))];
    const draftsTemplates = drafts.some(
      (draft) => draft.action === 'setTradeInPageTemplates',
    );
    const [entities, current, storage, own, templates, pricedIds] =
      await Promise.all([
        this.prisma.entity.findMany({
          where: { tenantId, id: { in: ids } },
          select: { id: true, name: true },
        }),
        this.currentPrices(tenantId, ids),
        this.prices.storageValues(tenantId),
        this.ownTexts(tenantId, ids),
        draftsTemplates ? this.pages.getTemplates(tenantId) : null,
        draftsTemplates ? tradeInDeviceIds(this.prisma, tenantId) : [],
      ]);
    const entityById = new Map(entities.map((entity) => [entity.id, entity]));
    const errors: string[] = [];
    const seen = new Set<string>();
    const checked: {
      input: TradeInDraftInput;
      target: string;
      before: TradeInPriceList | TradeInOwnTexts | TradeInTemplateTexts;
      warnings: string[];
    }[] = [];
    for (const [index, input] of drafts.entries()) {
      const target = tradeInDraftTarget(input);
      const key = draftKey(input.action, target);
      if (input.action === 'setTradeInPageTemplates') {
        if (seen.has(key)) {
          errors.push(`drafts[${index}]: the templates are drafted twice`);
          continue;
        }
        seen.add(key);
        // Read above whenever a templates draft is in the request
        const before = templates!;
        const faq =
          input.faq === undefined
            ? null
            : { before: before.faq, after: input.faq };
        checked.push({
          input,
          target,
          before,
          warnings: templateWarnings(
            textRows(before, input, TEMPLATE_TEXT_FIELDS),
            faq,
            pricedIds.length,
          ),
        });
        continue;
      }
      const entity = entityById.get(input.entityId);
      if (!entity) {
        errors.push(`drafts[${index}]: entity ${input.entityId} not found`);
        continue;
      }
      if (seen.has(key)) {
        errors.push(`drafts[${index}]: ${entity.name} is drafted twice`);
        continue;
      }
      seen.add(key);
      if (input.action === 'setTradeInPageText') {
        const before = own.get(entity.id) ?? NO_OWN_TEXTS;
        checked.push({
          input,
          target,
          before,
          warnings: pageTextWarnings(
            textRows(before, input, TRADE_IN_PAGE_TEXT_FIELDS),
            { priced: current.has(entity.id) },
          ),
        });
        continue;
      }
      const problems = await this.prices.problems(
        tenantId,
        entity,
        input.prices,
      );
      for (const problem of problems)
        errors.push(`drafts[${index}]: ${problem}`);
      const before = current.get(entity.id) ?? [];
      const rows = priceRows(before, input.prices, storage?.values ?? []);
      checked.push({ input, target, before, warnings: priceWarnings(rows) });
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
      payload: payloadOf(draft),
    }));
    const ids = [
      ...new Set(drafts.flatMap((draft) => deviceIdOf(draft.payload))),
    ];
    const [ancestors, current, storage, own, templates] = await Promise.all([
      ancestorsOf(this.prisma, tenantId, ids),
      this.currentPrices(tenantId, ids),
      this.prices.storageValues(tenantId),
      this.ownTexts(tenantId, ids),
      drafts.some((draft) => draft.payload.action === 'setTradeInPageTemplates')
        ? this.pages.getTemplates(tenantId)
        : null,
    ]);
    const noView = { attributeName: null, rows: [], texts: [], faq: null };
    return {
      ...set,
      drafts: drafts.map((draft) => {
        const { payload } = draft;
        const pending = draft.status === 'pending';
        if (payload.action === 'setTradeInPageTemplates') {
          const before = TradeInTemplateTextsSchema.parse(draft.before);
          return {
            ...draft,
            before,
            view: {
              ...noView,
              entityName: 'All trade-in pages',
              parentPath: [],
              texts: textRows(before, payload, TEMPLATE_TEXT_FIELDS),
              faq:
                payload.faq === undefined
                  ? null
                  : { before: before.faq, after: payload.faq },
              changedSince:
                pending &&
                templates !== null &&
                !sameTemplates(before, templates, payload),
            },
          };
        }
        const path = pathFrom(ancestors, payload.entityId);
        const device = {
          entityName: path.at(-1) ?? 'Deleted entity',
          parentPath: path.slice(0, -1),
        };
        if (payload.action === 'setTradeInPageText') {
          const before = TradeInOwnTextsSchema.parse(draft.before);
          return {
            ...draft,
            before,
            view: {
              ...noView,
              ...device,
              texts: textRows(before, payload, TRADE_IN_PAGE_TEXT_FIELDS),
              changedSince:
                pending &&
                !sameOwnTexts(
                  before,
                  own.get(payload.entityId) ?? NO_OWN_TEXTS,
                  payload,
                ),
            },
          };
        }
        const before = TradeInPriceListSchema.parse(draft.before);
        return {
          ...draft,
          before,
          view: {
            ...noView,
            ...device,
            attributeName: storage?.name ?? null,
            rows: priceRows(before, payload.prices, storage?.values ?? []),
            changedSince:
              pending &&
              !samePrices(before, current.get(payload.entityId) ?? []),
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
      (draft) => this.applyDraft(tenantId, draft),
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

  /** One draft saved through the Trade-in screen's save, unless stale */
  private applyDraft(
    tenantId: string,
    draft: { before: Prisma.JsonValue; payload: Prisma.JsonValue },
  ): Promise<DraftOutcome> {
    const payload = payloadOf(draft);
    switch (payload.action) {
      case 'setTradeInPrices':
        return this.savePrices(
          tenantId,
          payload,
          TradeInPriceListSchema.parse(draft.before),
        );
      case 'setTradeInPageText':
        return this.savePageText(
          tenantId,
          payload,
          TradeInOwnTextsSchema.parse(draft.before),
        );
      case 'setTradeInPageTemplates':
        return this.saveTemplates(
          tenantId,
          payload,
          TradeInTemplateTextsSchema.parse(draft.before),
        );
    }
  }

  private async savePrices(
    tenantId: string,
    { entityId, prices }: SetTradeInPricesDraft,
    before: TradeInPriceList,
  ): Promise<DraftOutcome> {
    const now = (await this.currentPrices(tenantId, [entityId])).get(entityId);
    if (!samePrices(before, now ?? [])) {
      return {
        status: 'stale',
        error: 'The device’s trade-in prices changed after drafting',
      };
    }
    await this.prices.save(tenantId, entityId, { prices });
    return { status: 'applied' };
  }

  private async savePageText(
    tenantId: string,
    draft: SetTradeInPageTextDraft,
    before: TradeInOwnTexts,
  ): Promise<DraftOutcome> {
    const now =
      (await this.ownTexts(tenantId, [draft.entityId])).get(draft.entityId) ??
      NO_OWN_TEXTS;
    if (!sameOwnTexts(before, now, draft)) {
      return {
        status: 'stale',
        error: 'The device’s trade-in page texts changed after drafting',
      };
    }
    // The texts the draft leaves out stay as they are
    const drafted = (field: (typeof TRADE_IN_PAGE_TEXT_FIELDS)[number]) =>
      draft[field] === undefined ? now[field] : draft[field];
    await this.pages.savePage(tenantId, draft.entityId, {
      description: drafted('description'),
      seoTitle: drafted('seoTitle'),
      seoDescription: drafted('seoDescription'),
    });
    return { status: 'applied' };
  }

  private async saveTemplates(
    tenantId: string,
    draft: SetTradeInPageTemplatesDraft,
    before: TradeInTemplateTexts,
  ): Promise<DraftOutcome> {
    const now = await this.pages.getTemplates(tenantId);
    if (!sameTemplates(before, now, draft)) {
      return {
        status: 'stale',
        error: 'The trade-in page templates changed after drafting',
      };
    }
    // saveTemplates changes only the fields given
    await this.pages.saveTemplates(tenantId, {
      descriptionTemplate: draft.descriptionTemplate,
      seoTitleTemplate: draft.seoTitleTemplate,
      seoDescriptionTemplate: draft.seoDescriptionTemplate,
      faq: draft.faq,
    });
    return { status: 'applied' };
  }

  /** The devices' own page texts (a device without any is absent) */
  private async ownTexts(
    tenantId: string,
    entityIds: string[],
  ): Promise<Map<string, TradeInOwnTexts>> {
    if (entityIds.length === 0) return new Map();
    const rows = await this.prisma.tradeInPageText.findMany({
      where: { tenantId, entityId: { in: entityIds } },
      select: {
        entityId: true,
        description: true,
        seoTitle: true,
        seoDescription: true,
      },
    });
    return new Map(rows.map(({ entityId, ...texts }) => [entityId, texts]));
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

/** The device a draft is about; none for the shared templates */
const deviceIdOf = (draft: TradeInDraftInput): string[] =>
  draft.action === 'setTradeInPageTemplates' ? [] : [draft.entityId];

/** A stored payload, parsed again: it was validated with this schema when drafted. */
function payloadOf(draft: { payload: Prisma.JsonValue }): TradeInDraftInput {
  return TradeInDraftInputSchema.parse(draft.payload);
}
