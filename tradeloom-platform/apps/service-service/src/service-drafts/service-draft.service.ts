import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CreateServiceSchema,
  DEFAULT_CONTENT_GUIDELINES,
  PrismaService,
  ServiceDraftInputSchema,
  UpdateServiceSchema,
  UpdateServiceTemplateSchema,
  applyDraftsInOrder,
  draftedPriceFields,
  pageArgs,
  serviceDraftTargetId,
  serviceOptionsArgs,
  toPage,
} from '@app/shared';
import type {
  ApiTokenScope,
  ApproveServiceChangeSetDto,
  CreateServiceDraft,
  CreateServiceDraftsDto,
  EditServiceDraftDto,
  ServiceChangeSetQuery,
  ServiceDraftInput,
  UpdateServiceOptionDraft,
} from '@app/shared';
import { CustomFieldService } from '../custom-field.service';
import { ServiceService } from '../service.service';
import { ServiceTemplateService } from '../service-template.service';
import { checkServiceDrafts } from './service-draft-checks';
import { newServiceLookup, takenCombinations } from './new-service-drafts';
import { serviceDraftViews } from './service-draft-views';

/** Pending change sets older than this are rejected (as page sets are) */
const PENDING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

type DraftRow = Prisma.ServiceDraftGetPayload<object>;

/** Who drafted: the token's user, and the token when drafted through one */
export interface Drafter {
  userId: string;
  apiTokenId: string | null;
  /** null: a signed-in person; a token's scopes otherwise */
  apiTokenScopes: ApiTokenScope[] | null;
}

/**
 * Service drafts (docs/design/content-agent.md, designs 2b and 2c): new services and
 * changes to existing services, service types and options an API client proposes and
 * an admin approves. Approving applies each draft through the screens' own create and
 * updates (ServiceService, ServiceTemplateService), so the store sync runs as for a
 * hand edit.
 */
@Injectable()
export class ServiceDraftService {
  private readonly logger = new Logger(ServiceDraftService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly services: ServiceService,
    private readonly serviceTemplates: ServiceTemplateService,
    private readonly customFields: CustomFieldService,
  ) {}

  async create(
    tenantId: string,
    drafter: Drafter,
    dto: CreateServiceDraftsDto,
  ) {
    refuseUnallowedPrices(drafter, dto.drafts);
    // The SEO limits: tenant-service's table, read only
    const guidelines = await this.prisma.contentGuidelines.findUnique({
      where: { tenantId },
    });
    const set = dto.changeSetId
      ? await this.pendingSet(tenantId, dto.changeSetId)
      : null;
    const existing = set
      ? await this.prisma.serviceDraft.findMany({
          where: { changeSetId: set.id, tenantId },
          orderBy: { position: 'asc' },
        })
      : [];

    // A draft for a record the set already drafts replaces that draft (in its place)
    const existingByTarget = new Map(
      existing.map((row) => [`${row.action}:${row.targetId}`, row]),
    );
    const replacing = dto.drafts.map(
      (draft) =>
        existingByTarget.get(
          `${draft.action}:${serviceDraftTargetId(draft)}`,
        ) ?? null,
    );
    const replacedIds = new Set(
      replacing.flatMap((row) => (row ? [row.id] : [])),
    );

    const { errors, checked } = await checkServiceDrafts(
      this.prisma,
      tenantId,
      dto.drafts,
      guidelines ?? DEFAULT_CONTENT_GUIDELINES,
      await this.customFields.changeChecker(tenantId),
    );
    if (errors.length > 0) {
      throw new BadRequestException(errors);
    }

    const changeSetId = await this.prisma.$transaction(async (tx) => {
      const target = set
        ? await tx.serviceChangeSet.update({
            where: { id: set.id },
            data: {
              ...(dto.title && { title: dto.title }),
              ...(dto.summary && { summary: dto.summary }),
              // An approval of the set as it was before is refused
              updatedAt: new Date(),
            },
          })
        : await tx.serviceChangeSet.create({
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
                tx.serviceDraft.update({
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
      await tx.serviceDraft.createMany({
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
      event: 'service_drafts_created',
      tenantId,
      changeSetId,
      count: checked.length,
      replaced: replacedIds.size,
      apiTokenId: drafter.apiTokenId,
    });
    return this.findOne(tenantId, changeSetId);
  }

  async findPage(tenantId: string, query: ServiceChangeSetQuery) {
    await this.rejectOld(tenantId);
    const where: Prisma.ServiceChangeSetWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
    };
    const [sets, total] = await this.prisma.$transaction([
      this.prisma.serviceChangeSet.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        include: { _count: { select: { drafts: true } } },
        ...pageArgs(query),
      }),
      this.prisma.serviceChangeSet.count({ where }),
    ]);
    return toPage(
      sets.map(({ _count, ...set }) => ({ ...set, draftCount: _count.drafts })),
      total,
      query,
    );
  }

  async findOne(tenantId: string, id: string) {
    const set = await this.prisma.serviceChangeSet.findFirst({
      where: { id, tenantId },
      include: { drafts: { orderBy: { position: 'asc' } } },
    });
    if (!set) throw new NotFoundException('Change set not found');
    const payloads = set.drafts.map(payloadOf);
    const views = await serviceDraftViews(this.prisma, tenantId, payloads);
    return {
      ...set,
      drafts: set.drafts.map((draft, index) => ({
        ...draft,
        payload: payloads[index],
        view: views[index],
      })),
    };
  }

  async reject(tenantId: string, id: string, userId: string) {
    const { count } = await this.prisma.serviceChangeSet.updateMany({
      where: { id, tenantId, status: 'pending' },
      data: {
        status: 'rejected',
        decidedByUserId: userId,
        decidedAt: new Date(),
      },
    });
    if (count === 0) await this.refuseNotPending(tenantId, id);
    this.logger.log({
      event: 'service_change_set_rejected',
      tenantId,
      changeSetId: id,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * An admin's edit of a draft before approving: replaced whole (same record and
   * action), checked as a drafted one is, the record's updatedAt read again. An admin
   * may change every field, prices included. Only at the set's version the admin saw
   * (`seenUpdatedAt`), which it moves on.
   */
  async editDraft(
    tenantId: string,
    id: string,
    draftId: string,
    userId: string,
    dto: EditServiceDraftDto,
  ) {
    await this.pendingSet(tenantId, id);
    const row = await this.prisma.serviceDraft.findFirst({
      where: { id: draftId, changeSetId: id, tenantId },
    });
    if (!row) throw new NotFoundException('Draft not found');
    if (
      row.action !== dto.draft.action ||
      row.targetId !== serviceDraftTargetId(dto.draft)
    ) {
      throw new BadRequestException(
        'An edited draft stays a change of the same record',
      );
    }
    const guidelines = await this.prisma.contentGuidelines.findUnique({
      where: { tenantId },
    });
    const { errors, checked } = await checkServiceDrafts(
      this.prisma,
      tenantId,
      [dto.draft],
      guidelines ?? DEFAULT_CONTENT_GUIDELINES,
      await this.customFields.changeChecker(tenantId),
    );
    if (errors.length > 0) throw new BadRequestException(errors);
    const [edited] = checked;

    const saved = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.serviceChangeSet.updateMany({
        where: {
          id,
          tenantId,
          status: 'pending',
          updatedAt: new Date(dto.seenUpdatedAt),
        },
        data: { updatedAt: new Date() },
      });
      if (count === 0) return false;
      await tx.serviceDraft.update({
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
      event: 'service_draft_edited',
      tenantId,
      changeSetId: id,
      draftId,
      userId,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * Applies the set's drafts in order, each through the screens' own update (its
   * own transaction, sync events after commit). A record edited since it was
   * drafted is skipped as stale. A failed draft stops the set; drafts applied
   * before it stay applied.
   */
  async approve(
    tenantId: string,
    id: string,
    userId: string,
    dto: ApproveServiceChangeSetDto,
  ) {
    // Claimed once (a second approval finds it no longer pending), and only as the
    // approver saw it: drafts added or replaced since leave it unclaimed
    const { count } = await this.prisma.serviceChangeSet.updateMany({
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
      await this.prisma.serviceDraft.updateMany({
        where: { changeSetId: id, tenantId, id: { in: dto.excludeDraftIds } },
        data: { status: 'excluded' },
      });
    }

    const drafts = await this.prisma.serviceDraft.findMany({
      where: { changeSetId: id, tenantId, status: 'pending' },
      orderBy: { position: 'asc' },
    });
    // Each record's updatedAt before this run: an option update rewrites its
    // type's other options too, and only changes made by someone else are stale
    const updatedAtBefore = await this.updatedAtOf(tenantId, drafts);

    const failure = await applyDraftsInOrder(
      drafts,
      (draft) => this.applyDraft(tenantId, draft, updatedAtBefore),
      async (draft, outcome) => {
        await this.prisma.serviceDraft.update({
          where: { id: draft.id },
          data:
            outcome.status === 'failed'
              ? { status: 'failed', error: outcome.error }
              : {
                  status: outcome.status,
                  error: outcome.error ?? null,
                  appliedAt: outcome.status === 'stale' ? null : new Date(),
                },
        });
      },
      this.logger,
    );

    await this.prisma.serviceChangeSet.update({
      where: { id },
      data: failure
        ? { status: 'failed', error: failure }
        : { status: 'applied' },
    });
    this.logger.log({
      event: 'service_change_set_applied',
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
    updatedAtBefore: Map<string, Date>,
  ): Promise<{ status: 'applied' | 'stale'; error?: string }> {
    const payload = payloadOf(draft);
    if (payload.action === 'createService') {
      return this.createService(tenantId, payload);
    }
    const before = updatedAtBefore.get(`${draft.action}:${draft.targetId}`);
    if (!before) throw new NotFoundException('The record no longer exists');
    if (before.getTime() !== draft.baseUpdatedAt?.getTime()) {
      return {
        status: 'stale',
        error: 'The record was edited after this draft was made',
      };
    }
    switch (payload.action) {
      // The narrowed changes in the update's full shape (fields not drafted absent)
      case 'updateService':
        await this.services.update(
          tenantId,
          payload.serviceId,
          UpdateServiceSchema.parse(payload.changes),
        );
        break;
      case 'updateServiceType':
        await this.serviceTemplates.update(
          tenantId,
          payload.serviceTemplateId,
          UpdateServiceTemplateSchema.parse(payload.changes),
        );
        break;
      case 'updateServiceOption':
        await this.updateOption(tenantId, payload);
        break;
    }
    return { status: 'applied' };
  }

  /**
   * A new service through the screens' create (integrity checks, sync event after
   * commit), named from its type's pattern as it is now. A service someone created
   * with the same combination since drafting makes the draft stale, never a second one.
   */
  private async createService(
    tenantId: string,
    draft: CreateServiceDraft,
  ): Promise<{ status: 'applied' | 'stale'; error?: string }> {
    const [describe, taken] = await Promise.all([
      newServiceLookup(this.prisma, tenantId, [draft]),
      takenCombinations(this.prisma, tenantId, [draft]),
    ]);
    const holder = [...taken.values()][0];
    if (holder) {
      return {
        status: 'stale',
        error: `"${holder}" was created for this combination after this draft was made`,
      };
    }
    const described = describe(draft);
    if ('problem' in described)
      throw new BadRequestException(described.problem);
    // The drafted fields in the create's full shape (fields not drafted absent)
    await this.services.create(
      tenantId,
      CreateServiceSchema.parse({
        ...draft.fields,
        name: described.name,
        entityId: draft.entityId,
        serviceTemplateId: draft.serviceTemplateId,
        serviceOptionId: draft.serviceOptionId,
        entityVariantId: draft.entityVariantId ?? null,
      }),
    );
    return { status: 'applied' };
  }

  /**
   * An option changes through its type's update, which takes the whole option list:
   * the list as it is, with this option's changes.
   */
  private async updateOption(
    tenantId: string,
    draft: UpdateServiceOptionDraft,
  ) {
    const option = await this.prisma.serviceOption.findFirst({
      where: { id: draft.serviceOptionId, tenantId },
      select: { serviceTemplateId: true },
    });
    if (!option) throw new NotFoundException('The option no longer exists');
    const options = await this.prisma.serviceOption.findMany({
      where: { tenantId, serviceTemplateId: option.serviceTemplateId },
      ...serviceOptionsArgs,
    });
    await this.serviceTemplates.update(
      tenantId,
      option.serviceTemplateId,
      UpdateServiceTemplateSchema.parse({
        options: options.map((current) => ({
          id: current.id,
          key: current.key,
          label: current.label,
          ...(current.id === draft.serviceOptionId && draft.changes),
        })),
      }),
    );
  }

  /** updatedAt now of every record the drafts change, by action and id */
  private async updatedAtOf(
    tenantId: string,
    drafts: DraftRow[],
  ): Promise<Map<string, Date>> {
    const idsFor = (action: DraftRow['action']) =>
      drafts.flatMap((draft) =>
        draft.action === action ? [draft.targetId] : [],
      );
    const select = { id: true, updatedAt: true } as const;
    const [services, templates, options] = await Promise.all([
      this.prisma.service.findMany({
        where: { tenantId, id: { in: idsFor('updateService') } },
        select,
      }),
      this.prisma.serviceTemplate.findMany({
        where: { tenantId, id: { in: idsFor('updateServiceType') } },
        select,
      }),
      this.prisma.serviceOption.findMany({
        where: { tenantId, id: { in: idsFor('updateServiceOption') } },
        select,
      }),
    ]);
    const entries = (
      action: DraftRow['action'],
      rows: { id: string; updatedAt: Date }[],
    ) => rows.map((row) => [`${action}:${row.id}`, row.updatedAt] as const);
    return new Map([
      ...entries('updateService', services),
      ...entries('updateServiceType', templates),
      ...entries('updateServiceOption', options),
    ]);
  }

  private async pendingSet(tenantId: string, id: string) {
    const set = await this.prisma.serviceChangeSet.findFirst({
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
    const set = await this.prisma.serviceChangeSet.findFirst({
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
    const { count } = await this.prisma.serviceChangeSet.updateMany({
      where: {
        tenantId,
        status: 'pending',
        createdAt: { lt: new Date(Date.now() - PENDING_DAYS * DAY_MS) },
      },
      data: { status: 'rejected', decidedAt: new Date() },
    });
    if (count > 0) {
      this.logger.log({
        event: 'service_change_sets_expired',
        tenantId,
        count,
      });
    }
  }
}

/**
 * Prices are their own permission (docs/design/content-agent.md, design 1a): a token
 * or Claude connection without prices:draft may draft services, but no price fields.
 */
function refuseUnallowedPrices(drafter: Drafter, drafts: ServiceDraftInput[]) {
  if (
    !drafter.apiTokenScopes ||
    drafter.apiTokenScopes.includes('prices:draft')
  )
    return;
  const priced = drafts.flatMap((draft, index) => {
    const fields = draftedPriceFields(draft);
    return fields.length ? [`draft ${index + 1} (${fields.join(', ')})`] : [];
  });
  if (priced.length > 0) {
    throw new ForbiddenException(
      `This connection may not change prices: ${priced.join('; ')}. Leave the price fields out, or ask the person to connect again with price changes allowed.`,
    );
  }
}

/** A stored payload, parsed again: it was validated with this schema when drafted. */
function payloadOf(draft: { payload: Prisma.JsonValue }): ServiceDraftInput {
  return ServiceDraftInputSchema.parse(draft.payload);
}
