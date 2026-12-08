import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ContentDraftInputSchema,
  DEFAULT_CONTENT_GUIDELINES,
  DRAFT_REF_PREFIX,
  EventBusService,
  PrismaService,
  applyDraftsInOrder,
  pageArgs,
  toPage,
} from '@app/shared';
import type {
  ApproveContentChangeSetDto,
  ContentChangeSetQuery,
  ContentDraftInput,
  CreateContentDraftsDto,
  EditContentDraftDto,
} from '@app/shared';
import { NodeService } from '../node.service';
import { checkDrafts, replaceKey } from './content-draft-checks';
import { draftViews } from './content-draft-views';

/** Pending change sets older than this are rejected (docs/design/content-agent.md). */
const PENDING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

type DraftRow = Prisma.ContentDraftGetPayload<object>;

/** Who drafted: the token's user, and the token when drafted through one */
export interface Drafter {
  userId: string;
  apiTokenId: string | null;
}

/**
 * Content drafts: changes to pages an API client proposes and an admin approves.
 * Approving applies each draft through NodeService (the screens' own create, update
 * and reorder, with their events), so a draft changes nothing a person could not.
 * Collection rules go to integration-service on the collection rule queue.
 */
@Injectable()
export class ContentDraftService {
  private readonly logger = new Logger(ContentDraftService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly nodeService: NodeService,
    private readonly eventBus: EventBusService,
  ) {}

  async create(
    tenantId: string,
    drafter: Drafter,
    dto: CreateContentDraftsDto,
  ) {
    const guidelines = await this.prisma.contentGuidelines.findUnique({
      where: { tenantId },
    });
    const set = dto.changeSetId
      ? await this.pendingSet(tenantId, dto.changeSetId)
      : null;
    const existing = set
      ? await this.prisma.contentDraft.findMany({
          where: { changeSetId: set.id, tenantId },
          orderBy: { position: 'asc' },
        })
      : [];

    // A page's update or collection rule the set already drafts is replaced (in its place)
    const existingByKey = new Map(
      existing.flatMap((row) => {
        const key = replaceKey(payloadOf(row));
        return key ? [[key, row] as const] : [];
      }),
    );
    const replacing = dto.drafts.map(
      (draft) => existingByKey.get(replaceKey(draft) ?? '') ?? null,
    );
    const replacedIds = new Set(
      replacing.flatMap((row) => (row ? [row.id] : [])),
    );

    const { errors, checked } = await checkDrafts(
      this.prisma,
      tenantId,
      existing
        .filter((row) => !replacedIds.has(row.id))
        .map((draft) => ({ key: draft.key, payload: payloadOf(draft) })),
      dto.drafts,
      guidelines ?? DEFAULT_CONTENT_GUIDELINES,
    );
    if (errors.length > 0) {
      throw new BadRequestException(errors);
    }

    const changeSetId = await this.prisma.$transaction(async (tx) => {
      const target = set
        ? await tx.contentChangeSet.update({
            where: { id: set.id },
            data: {
              ...(dto.title && { title: dto.title }),
              ...(dto.summary && { summary: dto.summary }),
              // An approval of the set as it was before is refused
              updatedAt: new Date(),
            },
          })
        : await tx.contentChangeSet.create({
            data: {
              tenantId,
              title: dto.title ?? '',
              summary: dto.summary ?? '',
              createdByUserId: drafter.userId,
              createdByApiTokenId: drafter.apiTokenId,
              guidelinesUpdatedAt: guidelines?.updatedAt ?? null,
            },
          });
      await Promise.all(
        checked.flatMap((draft, index) => {
          const row = replacing[index];
          return row
            ? [
                tx.contentDraft.update({
                  where: { id: row.id },
                  data: {
                    nodeId: draft.nodeId,
                    payload: draft.input,
                    baseUpdatedAt: draft.baseUpdatedAt,
                    warnings: draft.warnings,
                  },
                }),
              ]
            : [];
        }),
      );
      await tx.contentDraft.createMany({
        data: checked
          .filter((_, index) => !replacing[index])
          .map((draft, index) => ({
            tenantId,
            changeSetId: target.id,
            position: existing.length + index,
            key:
              draft.input.action === 'createNode'
                ? (draft.input.key ?? null)
                : null,
            action: draft.input.action,
            nodeId: draft.nodeId,
            payload: draft.input,
            baseUpdatedAt: draft.baseUpdatedAt,
            warnings: draft.warnings,
          })),
      });
      return target.id;
    });
    this.logger.log({
      event: 'content_drafts_created',
      tenantId,
      changeSetId,
      count: checked.length,
      replaced: replacedIds.size,
      apiTokenId: drafter.apiTokenId,
    });
    return this.findOne(tenantId, changeSetId);
  }

  async findPage(tenantId: string, query: ContentChangeSetQuery) {
    await this.rejectOld(tenantId);
    const where: Prisma.ContentChangeSetWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
    };
    const [sets, total] = await this.prisma.$transaction([
      this.prisma.contentChangeSet.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        include: { _count: { select: { drafts: true } } },
        ...pageArgs(query),
      }),
      this.prisma.contentChangeSet.count({ where }),
    ]);
    return toPage(
      sets.map(({ _count, ...set }) => ({ ...set, draftCount: _count.drafts })),
      total,
      query,
    );
  }

  async findOne(tenantId: string, id: string) {
    const set = await this.prisma.contentChangeSet.findFirst({
      where: { id, tenantId },
      include: { drafts: { orderBy: { position: 'asc' } } },
    });
    if (!set) throw new NotFoundException('Change set not found');
    const drafts = set.drafts.map((draft) => ({
      ...draft,
      payload: payloadOf(draft),
    }));
    const views = await draftViews(this.prisma, tenantId, drafts);
    return {
      ...set,
      drafts: drafts.map((draft, index) => ({ ...draft, view: views[index] })),
    };
  }

  async reject(tenantId: string, id: string, userId: string) {
    const { count } = await this.prisma.contentChangeSet.updateMany({
      where: { id, tenantId, status: 'pending' },
      data: {
        status: 'rejected',
        decidedByUserId: userId,
        decidedAt: new Date(),
      },
    });
    if (count === 0) await this.refuseNotPending(tenantId, id);
    this.logger.log({
      event: 'content_change_set_rejected',
      tenantId,
      changeSetId: id,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * An admin's edit of a page change before approving: the draft is replaced whole
   * (same page), checked as a drafted one is, and its page's updatedAt is read again.
   * Only at the set's version the admin saw (`seenUpdatedAt`), which it moves on.
   */
  async editDraft(
    tenantId: string,
    id: string,
    draftId: string,
    userId: string,
    dto: EditContentDraftDto,
  ) {
    await this.pendingSet(tenantId, id);
    const [guidelines, drafts] = await Promise.all([
      this.prisma.contentGuidelines.findUnique({ where: { tenantId } }),
      this.prisma.contentDraft.findMany({
        where: { changeSetId: id, tenantId },
        orderBy: { position: 'asc' },
      }),
    ]);
    const row = drafts.find((draft) => draft.id === draftId);
    if (!row) throw new NotFoundException('Draft not found');
    const stored = payloadOf(row);
    if (stored.action !== 'updateNode' || stored.nodeId !== dto.draft.nodeId) {
      throw new BadRequestException(
        'Only a page change can be edited, and it stays a change of the same page',
      );
    }

    const { errors, checked } = await checkDrafts(
      this.prisma,
      tenantId,
      drafts
        .filter((draft) => draft.id !== draftId)
        .map((draft) => ({ key: draft.key, payload: payloadOf(draft) })),
      [dto.draft],
      guidelines ?? DEFAULT_CONTENT_GUIDELINES,
    );
    if (errors.length > 0) throw new BadRequestException(errors);
    const [edited] = checked;

    const saved = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.contentChangeSet.updateMany({
        where: {
          id,
          tenantId,
          status: 'pending',
          updatedAt: new Date(dto.seenUpdatedAt),
        },
        data: { updatedAt: new Date() },
      });
      if (count === 0) return false;
      await tx.contentDraft.update({
        where: { id: row.id },
        data: {
          payload: edited.input,
          baseUpdatedAt: edited.baseUpdatedAt,
          warnings: edited.warnings,
        },
      });
      return true;
    });
    if (!saved) await this.refuseNotPending(tenantId, id);
    this.logger.log({
      event: 'content_draft_edited',
      tenantId,
      changeSetId: id,
      draftId,
      userId,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * Applies the set's drafts in order, each through NodeService (its own
   * transaction, events after commit). A failed draft stops the set (status
   * failed); drafts applied before it stay applied. A page edited since it was
   * drafted, or a list changed since, is skipped as stale.
   */
  async approve(
    tenantId: string,
    id: string,
    userId: string,
    dto: ApproveContentChangeSetDto,
  ) {
    // Claimed once (a second approval finds it no longer pending), and only as the
    // approver saw it: drafts added or replaced since leave it unclaimed
    const { count } = await this.prisma.contentChangeSet.updateMany({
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
      await this.prisma.contentDraft.updateMany({
        where: { changeSetId: id, tenantId, id: { in: dto.excludeDraftIds } },
        data: { status: 'excluded' },
      });
    }

    const drafts = await this.prisma.contentDraft.findMany({
      where: { changeSetId: id, tenantId, status: 'pending' },
      orderBy: { position: 'asc' },
    });
    // Each updated page's updatedAt before this run: later drafts of the run change
    // it too (a reorder), and only changes made by someone else make a draft stale
    const updatedAtBefore = await this.updatedAtOf(tenantId, drafts);
    const created = new Map<string, string>();
    const resolve = (ref: string) => {
      if (!ref.startsWith(DRAFT_REF_PREFIX)) return ref;
      const nodeId = created.get(ref.slice(DRAFT_REF_PREFIX.length));
      if (!nodeId) throw new ConflictException(`${ref} was not created`);
      return nodeId;
    };

    const failure = await applyDraftsInOrder(
      drafts,
      async (draft) => {
        const outcome = await this.applyDraft(
          tenantId,
          draft,
          resolve,
          updatedAtBefore,
        );
        if (outcome.createdKey && outcome.nodeId) {
          created.set(outcome.createdKey, outcome.nodeId);
        }
        return outcome;
      },
      async (draft, outcome) => {
        await this.prisma.contentDraft.update({
          where: { id: draft.id },
          data:
            outcome.status === 'failed'
              ? { status: 'failed', error: outcome.error }
              : {
                  status: outcome.status,
                  nodeId: outcome.nodeId ?? draft.nodeId,
                  error: outcome.error ?? null,
                  appliedAt: outcome.status === 'stale' ? null : new Date(),
                },
        });
      },
      this.logger,
    );

    await this.prisma.contentChangeSet.update({
      where: { id },
      data: failure
        ? { status: 'failed', error: failure }
        : { status: 'applied' },
    });
    this.logger.log({
      event: 'content_change_set_applied',
      tenantId,
      changeSetId: id,
      drafts: drafts.length,
      failed: failure !== null,
    });
    return this.findOne(tenantId, id);
  }

  private async applyDraft(
    tenantId: string,
    draft: DraftRow,
    resolve: (ref: string) => string,
    updatedAtBefore: Map<string, Date>,
  ): Promise<{
    status: 'applied' | 'queued' | 'stale';
    nodeId?: string;
    createdKey?: string;
    error?: string;
  }> {
    const payload = payloadOf(draft);
    switch (payload.action) {
      case 'createNode': {
        const { parentId, ...node } = payload.node;
        const page = await this.nodeService.create(tenantId, {
          ...node,
          parentId: parentId ? resolve(parentId) : null,
          // New pages go first in their list, as on the screens; reorderNodes orders
          position: undefined,
        });
        return { status: 'applied', nodeId: page.id, createdKey: payload.key };
      }
      case 'updateNode': {
        const before = updatedAtBefore.get(payload.nodeId);
        if (!before) throw new NotFoundException('The page no longer exists');
        if (before.getTime() !== draft.baseUpdatedAt?.getTime()) {
          return {
            status: 'stale',
            error: 'The page was edited after this draft was made',
          };
        }
        await this.nodeService.update(tenantId, payload.nodeId, {
          ...payload.changes,
          position: undefined,
        });
        return { status: 'applied' };
      }
      case 'reorderNodes': {
        const parentId = payload.parentId ? resolve(payload.parentId) : null;
        const nodeIds = payload.nodeIds.map(resolve);
        const children = await this.prisma.node.findMany({
          where: { tenantId, parentId },
          select: { id: true },
        });
        const current = new Set(children.map((child) => child.id));
        if (
          current.size !== nodeIds.length ||
          nodeIds.some((nodeId) => !current.has(nodeId))
        ) {
          return {
            status: 'stale',
            error:
              'Pages were added to or removed from this list after drafting',
          };
        }
        await this.nodeService.reorder(tenantId, parentId, { nodeIds });
        return { status: 'applied' };
      }
      case 'setCollectionRule': {
        const nodeId = resolve(payload.nodeId);
        await this.eventBus.requestCollectionRule({
          tenantId,
          nodeId,
          provider: payload.provider,
          matchPolicy: payload.matchPolicy,
          rules: payload.rules,
          draftId: draft.id,
          timestamp: new Date(),
        });
        return { status: 'queued', nodeId };
      }
    }
  }

  private async updatedAtOf(
    tenantId: string,
    drafts: DraftRow[],
  ): Promise<Map<string, Date>> {
    const ids = drafts.flatMap((draft) => {
      const payload = payloadOf(draft);
      return payload.action === 'updateNode' ? [payload.nodeId] : [];
    });
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.node.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, updatedAt: true },
    });
    return new Map(rows.map((row) => [row.id, row.updatedAt]));
  }

  private async pendingSet(tenantId: string, id: string) {
    const set = await this.prisma.contentChangeSet.findFirst({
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
    const set = await this.prisma.contentChangeSet.findFirst({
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
    const { count } = await this.prisma.contentChangeSet.updateMany({
      where: {
        tenantId,
        status: 'pending',
        createdAt: { lt: new Date(Date.now() - PENDING_DAYS * DAY_MS) },
      },
      data: { status: 'rejected', decidedAt: new Date() },
    });
    if (count > 0) {
      this.logger.log({
        event: 'content_change_sets_expired',
        tenantId,
        count,
      });
    }
  }
}

/** A stored payload, parsed again: it was validated with this schema when drafted. */
function payloadOf(draft: { payload: Prisma.JsonValue }): ContentDraftInput {
  return ContentDraftInputSchema.parse(draft.payload);
}
