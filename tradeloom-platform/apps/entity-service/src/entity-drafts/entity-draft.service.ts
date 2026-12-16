import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CreateAttributeValueSchema,
  CreateEntitySchema,
  EntityDraftInputSchema,
  UpdateEntitySchema,
  PrismaService,
  applyDraftsInOrder,
  pageArgs,
  toPage,
} from '@app/shared';
import type {
  ApproveEntityChangeSetDto,
  CreateEntityDraft,
  CreateEntityDraftsDto,
  DraftOutcome,
  EntityChangeSetQuery,
  EntityDraftInput,
  UpdateEntityDraft,
} from '@app/shared';
import { EntityService } from '../entity.service';
import { EntityAttributeService } from '../entity-attribute.service';
import { EntityAttributeValueService } from '../entity-attribute-value.service';
import { attributeValueKey } from '../attribute-value-key';
import { checkEntityDrafts } from './entity-draft-checks';
import {
  entityDraftLookup,
  toEntityDraftView,
  type ResolvedAttribute,
} from './entity-draft-lookup';

/** Pending change sets older than this are rejected (as page and service sets are) */
const PENDING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Who drafted: the token's user, and the token when drafted through one */
export interface Drafter {
  userId: string;
  apiTokenId: string | null;
}

type EntityDraftOutcome = DraftOutcome & { entityId?: string };

/**
 * Entity drafts (docs/design/content-agent.md, design 2c): new entities an API client
 * proposes and changes to existing ones (image, alt text, attribute values) an admin
 * approves. Approving writes each through the screens' own create, update and
 * attribute writes (EntityService, EntityAttributeValueService), so the
 * store sync runs as for a hand-made entity. The new entity's id is kept on its draft:
 * its pages and services are drafted from it in a second round.
 */
@Injectable()
export class EntityDraftService {
  private readonly logger = new Logger(EntityDraftService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: EntityService,
    private readonly attributes: EntityAttributeService,
    private readonly attributeValues: EntityAttributeValueService,
  ) {}

  async create(tenantId: string, drafter: Drafter, dto: CreateEntityDraftsDto) {
    const set = dto.changeSetId
      ? await this.pendingSet(tenantId, dto.changeSetId)
      : null;
    const existing = set
      ? await this.prisma.entityDraft.findMany({
          where: { changeSetId: set.id, tenantId },
          orderBy: { position: 'asc' },
        })
      : [];

    const { errors, checked } = await checkEntityDrafts(
      this.prisma,
      tenantId,
      dto.drafts,
    );
    if (errors.length > 0) throw new BadRequestException(errors);

    // A draft with the target (slug, or entity) of one the set has replaces it (in its place)
    const existingByTarget = new Map(
      existing.map((row) => [`${row.action}:${row.targetId}`, row]),
    );
    const replacing = checked.map(
      (draft) =>
        existingByTarget.get(`${draft.input.action}:${draft.targetId}`) ?? null,
    );

    const changeSetId = await this.prisma.$transaction(async (tx) => {
      const target = set
        ? await tx.entityChangeSet.update({
            where: { id: set.id },
            data: {
              ...(dto.title && { title: dto.title }),
              ...(dto.summary && { summary: dto.summary }),
              // An approval of the set as it was before is refused
              updatedAt: new Date(),
            },
          })
        : await tx.entityChangeSet.create({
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
                tx.entityDraft.update({
                  where: { id: row.id },
                  data: {
                    payload: draft.input,
                    baseUpdatedAt: draft.baseUpdatedAt,
                    warnings: draft.warnings,
                  },
                }),
              ]
            : [];
        }),
      );
      await tx.entityDraft.createMany({
        data: checked
          .filter((_, index) => !replacing[index])
          .map((draft, index) => ({
            tenantId,
            changeSetId: target.id,
            position: existing.length + index,
            action: draft.input.action,
            targetId: draft.targetId,
            payload: draft.input,
            baseUpdatedAt: draft.baseUpdatedAt,
            warnings: draft.warnings,
          })),
      });
      return target.id;
    });
    this.logger.log({
      event: 'entity_drafts_created',
      tenantId,
      changeSetId,
      count: checked.length,
      replaced: replacing.filter(Boolean).length,
      apiTokenId: drafter.apiTokenId,
    });
    return this.findOne(tenantId, changeSetId);
  }

  async findPage(tenantId: string, query: EntityChangeSetQuery) {
    await this.rejectOld(tenantId);
    const where: Prisma.EntityChangeSetWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
    };
    const [sets, total] = await this.prisma.$transaction([
      this.prisma.entityChangeSet.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        include: { _count: { select: { drafts: true } } },
        ...pageArgs(query),
      }),
      this.prisma.entityChangeSet.count({ where }),
    ]);
    return toPage(
      sets.map(({ _count, ...set }) => ({ ...set, draftCount: _count.drafts })),
      total,
      query,
    );
  }

  async findOne(tenantId: string, id: string) {
    const set = await this.prisma.entityChangeSet.findFirst({
      where: { id, tenantId },
      include: { drafts: { orderBy: { position: 'asc' } } },
    });
    if (!set) throw new NotFoundException('Change set not found');
    const payloads = set.drafts.map(payloadOf);
    const describe = await entityDraftLookup(this.prisma, tenantId, payloads);
    return {
      ...set,
      drafts: set.drafts.map((draft, index) => ({
        ...draft,
        payload: payloads[index],
        view: toEntityDraftView(describe(payloads[index])),
      })),
    };
  }

  async reject(tenantId: string, id: string, userId: string) {
    const { count } = await this.prisma.entityChangeSet.updateMany({
      where: { id, tenantId, status: 'pending' },
      data: {
        status: 'rejected',
        decidedByUserId: userId,
        decidedAt: new Date(),
      },
    });
    if (count === 0) await this.refuseNotPending(tenantId, id);
    this.logger.log({
      event: 'entity_change_set_rejected',
      tenantId,
      changeSetId: id,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * Applies the set's drafts in order, each through the screens' own create or update
   * (its own write, sync events after it). An entity edited after its update was
   * drafted is skipped as stale. A failed draft (a slug taken since drafting, an image
   * that cannot be copied, an entity deleted since) stops the set; drafts applied
   * before it stay.
   */
  async approve(
    tenantId: string,
    id: string,
    userId: string,
    dto: ApproveEntityChangeSetDto,
  ) {
    // Claimed once, and only as the approver saw it
    const { count } = await this.prisma.entityChangeSet.updateMany({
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
      await this.prisma.entityDraft.updateMany({
        where: { changeSetId: id, tenantId, id: { in: dto.excludeDraftIds } },
        data: { status: 'excluded' },
      });
    }

    const drafts = await this.prisma.entityDraft.findMany({
      where: { changeSetId: id, tenantId, status: 'pending' },
      orderBy: { position: 'asc' },
    });
    const failure = await applyDraftsInOrder<
      (typeof drafts)[number],
      EntityDraftOutcome
    >(
      drafts,
      (draft) => {
        const payload = payloadOf(draft);
        return payload.action === 'createEntity'
          ? this.createEntity(tenantId, payload)
          : this.updateEntity(tenantId, payload, draft.baseUpdatedAt);
      },
      async (draft, outcome) => {
        await this.prisma.entityDraft.update({
          where: { id: draft.id },
          data:
            outcome.status === 'failed'
              ? { status: 'failed', error: outcome.error }
              : {
                  status: outcome.status,
                  error: outcome.error ?? null,
                  entityId: outcome.entityId ?? null,
                  appliedAt: new Date(),
                },
        });
      },
      this.logger,
    );

    await this.prisma.entityChangeSet.update({
      where: { id },
      data: failure
        ? { status: 'failed', error: failure }
        : { status: 'applied' },
    });
    this.logger.log({
      event: 'entity_change_set_applied',
      tenantId,
      changeSetId: id,
      drafts: drafts.length,
      failed: failure !== null,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * One new entity: its new attribute values first (on their attributes), then the
   * entity through the screens' create, then its values.
   */
  private async createEntity(
    tenantId: string,
    draft: CreateEntityDraft,
  ): Promise<EntityDraftOutcome> {
    const describe = await entityDraftLookup(this.prisma, tenantId, [draft]);
    const described = describe(draft);
    if (described.problems.length > 0) {
      throw new BadRequestException(described.problems.join('; '));
    }
    const valueIds = await this.valueIdsFor(tenantId, described.attributes);
    // The drafted fields in the create's full shape (fields not drafted absent)
    const entity = await this.entities.create(
      tenantId,
      CreateEntitySchema.parse(draft.entity),
    );
    if (valueIds.length > 0) {
      await this.attributeValues.setEntityAttributes(
        tenantId,
        entity.id,
        valueIds,
      );
    }
    return { status: 'applied', entityId: entity.id };
  }

  /**
   * An existing entity's attribute values (new labels created first; the attributes
   * not drafted keep theirs), then its image and alt text through the screens' update
   */
  private async updateEntity(
    tenantId: string,
    draft: UpdateEntityDraft,
    baseUpdatedAt: Date | null,
  ): Promise<EntityDraftOutcome> {
    const entity = await this.prisma.entity.findFirst({
      where: { id: draft.entityId, tenantId },
      select: { updatedAt: true },
    });
    if (!entity) throw new NotFoundException('The entity no longer exists');
    if (entity.updatedAt.getTime() !== baseUpdatedAt?.getTime()) {
      return {
        status: 'stale',
        error: 'The entity was edited after this draft was made',
        entityId: draft.entityId,
      };
    }
    const { attributes, ...fields } = draft.changes;
    if (attributes) {
      const describe = await entityDraftLookup(this.prisma, tenantId, [draft]);
      const described = describe(draft);
      if (described.problems.length > 0) {
        throw new BadRequestException(described.problems.join('; '));
      }
      const valueIds = await this.valueIdsFor(tenantId, described.attributes);
      await this.attributeValues.replaceEntityAttributes(
        tenantId,
        draft.entityId,
        described.attributes.map((attribute) => attribute.attributeId),
        valueIds,
      );
    }
    if (Object.values(fields).some((value) => value !== undefined)) {
      // The drafted fields in the update's full shape (fields not drafted absent)
      await this.entities.update(
        tenantId,
        draft.entityId,
        UpdateEntitySchema.parse(fields),
      );
    }
    return { status: 'applied', entityId: draft.entityId };
  }

  /** The values' ids, creating the labels the attributes do not have yet */
  private async valueIdsFor(
    tenantId: string,
    attributes: ResolvedAttribute[],
  ): Promise<string[]> {
    const ids: string[] = [];
    for (const attribute of attributes) {
      for (const value of attribute.values) {
        if (value.attributeValueId) {
          ids.push(value.attributeValueId);
          continue;
        }
        const created = await this.attributes.createValue(
          tenantId,
          attribute.attributeId,
          CreateAttributeValueSchema.parse({
            value: attributeValueKey(value.label),
            label: value.label,
          }),
        );
        ids.push(created.id);
      }
    }
    return ids;
  }

  private async pendingSet(tenantId: string, id: string) {
    const set = await this.prisma.entityChangeSet.findFirst({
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
    const set = await this.prisma.entityChangeSet.findFirst({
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
    const { count } = await this.prisma.entityChangeSet.updateMany({
      where: {
        tenantId,
        status: 'pending',
        createdAt: { lt: new Date(Date.now() - PENDING_DAYS * DAY_MS) },
      },
      data: { status: 'rejected', decidedAt: new Date() },
    });
    if (count > 0) {
      this.logger.log({ event: 'entity_change_sets_expired', tenantId, count });
    }
  }
}

/** A stored payload, parsed again: it was validated with this schema when drafted. */
function payloadOf(draft: { payload: Prisma.JsonValue }): EntityDraftInput {
  return EntityDraftInputSchema.parse(draft.payload);
}
