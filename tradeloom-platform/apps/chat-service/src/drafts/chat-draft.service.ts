import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ChatDraftBeforeSchema,
  ChatDraftInputSchema,
  MAX_CHAT_QUESTIONS,
  MAX_CHAT_WEB_PAGES,
  PrismaService,
  apiError,
  applyDraftsInOrder,
  chatDraftTarget,
  chatPageAddress,
  draftMessage,
  pageArgs,
  sameChatText,
  toPage,
} from '@app/shared';
import type {
  ApproveChatChangeSetDto,
  ChatChangeSetQuery,
  ChatDraftInput,
  ChatQuestionFields,
  ChatServiceFields,
  ChatWebPageFields,
  CreateChatDraftsDto,
  DraftOutcome,
} from '@app/shared';
import { ChatQuestionService } from '../knowledge/chat-question.service';
import {
  ChatSimpleServices,
  hasSimpleServices,
} from '../knowledge/chat-simple-services';
import { ChatWebPages } from '../knowledge/chat-web-pages';
import {
  draftView,
  draftedFields,
  questionFields,
  sameFields,
  serviceFields,
  webPageFields,
} from './chat-draft-diff';
import type { ChatDraftFields } from './chat-draft-diff';

type Fields = ChatDraftFields;

/** Pending change sets older than this are rejected (as the other sets are) */
const PENDING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A draft's set key: one draft per action and target */
const draftKey = (action: string, target: string) => `${action}:${target}`;

/** Who drafted: the token's user, and the token when drafted through one */
export interface Drafter {
  userId: string;
  apiTokenId: string | null;
}

/** The shop's questions, services and web pages now, by id */
interface Current {
  questions: Map<string, ChatQuestionFields>;
  services: Map<string, ChatServiceFields>;
  webPages: Map<string, ChatWebPageFields>;
  // The shop's Allowed websites: a page is added only on one of them
  allowedOrigins: Set<string>;
  // A shop with the catalog answers from its services, not from its own list
  hasSimpleServices: boolean;
}

/**
 * Chat drafts (docs/design/content-agent.md, design 2f): the bot's questions and answers
 * and a chat-only shop's own services, created, changed or removed by an API client and
 * saved only when an admin approves the set. Approving saves through the Chat screen's own
 * saves (ChatQuestionService, ChatSimpleServices: their limits, the bot's fact in the same
 * transaction). A draft whose question or service changed or went after drafting is
 * skipped as stale.
 */
@Injectable()
export class ChatDraftService {
  private readonly logger = new Logger(ChatDraftService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly questions: ChatQuestionService,
    private readonly services: ChatSimpleServices,
    private readonly webPages: ChatWebPages,
  ) {}

  async create(tenantId: string, drafter: Drafter, dto: CreateChatDraftsDto) {
    const set = dto.changeSetId
      ? await this.pendingSet(tenantId, dto.changeSetId)
      : null;
    const checked = this.check(dto.drafts, await this.current(tenantId));

    const existing = set
      ? await this.prisma.chatDraft.findMany({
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
    const beforeOf = (before: Fields | null) => before ?? Prisma.DbNull;

    const changeSetId = await this.prisma.$transaction(async (tx) => {
      const target = set
        ? await tx.chatChangeSet.update({
            where: { id: set.id },
            data: {
              ...(dto.title && { title: dto.title }),
              ...(dto.summary && { summary: dto.summary }),
              // An approval of the set as it was before is refused
              updatedAt: new Date(),
            },
          })
        : await tx.chatChangeSet.create({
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
                tx.chatDraft.update({
                  where: { id: row.id },
                  data: {
                    payload: draft.input,
                    before: beforeOf(draft.before),
                    warnings: draft.warnings,
                  },
                }),
              ]
            : [];
        }),
      );
      await tx.chatDraft.createMany({
        data: checked
          .filter((_, index) => !replacing[index])
          .map((draft, index) => ({
            tenantId,
            changeSetId: target.id,
            position: existing.length + index,
            action: draft.input.action,
            targetId: draft.target,
            before: beforeOf(draft.before),
            payload: draft.input,
            warnings: draft.warnings,
          })),
      });
      return target.id;
    });
    this.logger.log({
      event: 'chat_drafts_created',
      tenantId,
      changeSetId,
      count: checked.length,
      replaced: replacing.filter(Boolean).length,
      apiTokenId: drafter.apiTokenId,
    });
    return this.findOne(tenantId, changeSetId);
  }

  /**
   * Every draft checked against the shop's list: a change or removal names one of its
   * questions or services, each once per request; any problem refuses the whole request
   * (400). Each gets the record as it is now (`before`) and warnings.
   */
  private check(drafts: ChatDraftInput[], current: Current) {
    const errors: string[] = [];
    const seen = new Set<string>();
    const questionTexts = new Set(
      [...current.questions.values()].map((row) => sameChatText(row.question)),
    );
    const serviceNames = new Set(
      [...current.services.values()].map((row) => sameChatText(row.name)),
    );
    const count = (action: ChatDraftInput['action']) =>
      drafts.filter((draft) => draft.action === action).length;
    const adding = count('createQuestion');
    const room =
      MAX_CHAT_QUESTIONS - current.questions.size + count('deleteQuestion');
    const addingPages = count('addWebPage');
    const pageRoom =
      MAX_CHAT_WEB_PAGES - current.webPages.size + count('deleteWebPage');
    const pageAddresses = new Set(
      [...current.webPages.values()].map((page) => page.url),
    );

    const checked: {
      input: ChatDraftInput;
      target: string;
      before: Fields | null;
      warnings: string[];
    }[] = [];
    for (const [index, input] of drafts.entries()) {
      const target = chatDraftTarget(input);
      const key = draftKey(input.action, target);
      if (seen.has(key)) {
        errors.push(`drafts[${index}]: drafted twice in this request`);
        continue;
      }
      seen.add(key);
      if (input.action.endsWith('Service') && !current.hasSimpleServices) {
        errors.push(
          `drafts[${index}]: the shop's plan has no own services list (the bot answers from its catalog)`,
        );
        continue;
      }
      const warnings: string[] = [];
      let before: Fields | null = null;
      switch (input.action) {
        case 'createQuestion':
          if (questionTexts.has(sameChatText(input.question))) {
            warnings.push(
              draftMessage('sameQuestionExists', { question: input.question }),
            );
          }
          if (adding > room) {
            warnings.push(
              draftMessage('chatQuestionsFull', {
                count: String(current.questions.size),
                max: String(MAX_CHAT_QUESTIONS),
                adding: String(adding),
              }),
            );
          }
          break;
        case 'createService':
          if (serviceNames.has(sameChatText(input.service.name))) {
            warnings.push(
              draftMessage('sameServiceExists', { name: input.service.name }),
            );
          }
          break;
        case 'updateQuestion':
        case 'deleteQuestion':
          before = current.questions.get(input.questionId) ?? null;
          if (!before) {
            errors.push(
              `drafts[${index}]: question ${input.questionId} not found`,
            );
          }
          break;
        case 'updateService':
        case 'deleteService':
          before = current.services.get(input.serviceId) ?? null;
          if (!before) {
            errors.push(
              `drafts[${index}]: service ${input.serviceId} not found`,
            );
          }
          break;
        case 'addWebPage': {
          const address = chatPageAddress(input.url);
          if (!current.allowedOrigins.has(new URL(address).origin)) {
            errors.push(
              `drafts[${index}]: ${address} is not on the shop's Allowed websites (Chat → Settings)`,
            );
          } else if (pageAddresses.has(address)) {
            errors.push(`drafts[${index}]: ${address} is already in the list`);
          }
          if (addingPages > pageRoom) {
            warnings.push(
              draftMessage('chatWebPagesFull', {
                count: String(current.webPages.size),
                max: String(MAX_CHAT_WEB_PAGES),
                adding: String(addingPages),
              }),
            );
          }
          break;
        }
        case 'updateWebPage':
        case 'deleteWebPage':
          before = current.webPages.get(input.pageId) ?? null;
          if (!before) {
            errors.push(`drafts[${index}]: web page ${input.pageId} not found`);
          }
          break;
      }
      checked.push({ input, target, before, warnings });
    }
    if (errors.length > 0) throw new BadRequestException(errors);
    return checked;
  }

  async findPage(tenantId: string, query: ChatChangeSetQuery) {
    await this.rejectOld(tenantId);
    const where: Prisma.ChatChangeSetWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
    };
    const [sets, total] = await this.prisma.$transaction([
      this.prisma.chatChangeSet.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        include: { _count: { select: { drafts: true } } },
        ...pageArgs(query),
      }),
      this.prisma.chatChangeSet.count({ where }),
    ]);
    return toPage(
      sets.map(({ _count, ...set }) => ({ ...set, draftCount: _count.drafts })),
      total,
      query,
    );
  }

  async findOne(tenantId: string, id: string) {
    const set = await this.prisma.chatChangeSet.findFirst({
      where: { id, tenantId },
      include: { drafts: { orderBy: { position: 'asc' } } },
    });
    if (!set) throw new NotFoundException(apiError('changeSetNotFound'));
    const current = await this.current(tenantId);
    return {
      ...set,
      drafts: set.drafts.map((draft) => {
        const payload = payloadOf(draft);
        const before = beforeOf(draft);
        const changedSince =
          draft.status === 'pending' &&
          !sameFields(before, nowOf(payload, current));
        return {
          ...draft,
          payload,
          before,
          view: draftView(payload, before, changedSince),
        };
      }),
    };
  }

  async reject(tenantId: string, id: string, userId: string) {
    const { count } = await this.prisma.chatChangeSet.updateMany({
      where: { id, tenantId, status: 'pending' },
      data: {
        status: 'rejected',
        decidedByUserId: userId,
        decidedAt: new Date(),
      },
    });
    if (count === 0) await this.refuseNotPending(tenantId, id);
    this.logger.log({
      event: 'chat_change_set_rejected',
      tenantId,
      changeSetId: id,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * Saves the set's drafts in order through the Chat screen's saves. A question or service
   * changed or removed after drafting is skipped (stale); a failure (the question limit)
   * stops the set, drafts saved before it stay saved.
   */
  async approve(
    tenantId: string,
    id: string,
    userId: string,
    dto: ApproveChatChangeSetDto,
  ) {
    // Claimed once, and only as the approver saw it
    const { count } = await this.prisma.chatChangeSet.updateMany({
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
      await this.prisma.chatDraft.updateMany({
        where: { changeSetId: id, tenantId, id: { in: dto.excludeDraftIds } },
        data: { status: 'excluded' },
      });
    }

    const drafts = await this.prisma.chatDraft.findMany({
      where: { changeSetId: id, tenantId, status: 'pending' },
      orderBy: { position: 'asc' },
    });
    const failure = await applyDraftsInOrder(
      drafts,
      (draft) => this.applyDraft(tenantId, draft),
      async (draft, outcome) => {
        await this.prisma.chatDraft.update({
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

    await this.prisma.chatChangeSet.update({
      where: { id },
      data: failure
        ? { status: 'failed', error: failure }
        : { status: 'applied' },
    });
    this.logger.log({
      event: 'chat_change_set_applied',
      tenantId,
      changeSetId: id,
      drafts: drafts.length,
      failed: failure !== null,
    });
    return this.findOne(tenantId, id);
  }

  /** One draft saved through the Chat screen's save, unless stale */
  private async applyDraft(
    tenantId: string,
    draft: { before: Prisma.JsonValue; payload: Prisma.JsonValue },
  ): Promise<DraftOutcome> {
    const payload = payloadOf(draft);
    const before = beforeOf(draft);
    if (before !== null) {
      const now = nowOf(payload, await this.current(tenantId));
      if (!sameFields(before, now)) {
        return {
          status: 'stale',
          error: draftMessage(now === null ? 'recordDeleted' : 'recordEdited'),
        };
      }
    }
    const fields = draftedFields(payload, before);
    switch (payload.action) {
      case 'createQuestion':
        await this.questions.create(tenantId, fields as ChatQuestionFields);
        break;
      case 'updateQuestion':
        await this.questions.update(
          tenantId,
          payload.questionId,
          fields as ChatQuestionFields,
        );
        break;
      case 'deleteQuestion':
        await this.questions.delete(tenantId, payload.questionId);
        break;
      case 'createService':
        await this.services.create(tenantId, fields as ChatServiceFields);
        break;
      case 'updateService':
        await this.services.update(
          tenantId,
          payload.serviceId,
          fields as ChatServiceFields,
        );
        break;
      case 'deleteService':
        await this.services.delete(tenantId, payload.serviceId);
        break;
      case 'addWebPage':
        return this.addWebPage(tenantId, payload.url);
      case 'updateWebPage':
        await this.webPages.update(tenantId, payload.pageId, payload.included);
        break;
      case 'deleteWebPage':
        await this.webPages.delete(tenantId, payload.pageId);
        break;
    }
    return { status: 'applied' };
  }

  /**
   * Adds a page as the screen does (read at once). Added meanwhile: stale; no longer on the
   * Allowed websites or over the limit: the set stops, as at the question limit
   */
  private async addWebPage(
    tenantId: string,
    url: string,
  ): Promise<DraftOutcome> {
    const result = await this.webPages.add(tenantId, [url]);
    if (result.added > 0) return { status: 'applied' };
    const skip = result.skipped[0];
    if (skip?.code === 'listed') {
      return { status: 'stale', error: draftMessage('webPageListed') };
    }
    throw new BadRequestException(
      skip?.code === 'notAllowed'
        ? draftMessage('webPageNotAllowed')
        : (skip?.reason ?? draftMessage('unexpected')),
    );
  }

  private async current(tenantId: string): Promise<Current> {
    const [questions, services, webPages, settings, tenant] = await Promise.all(
      [
        this.prisma.chatQuestion.findMany({ where: { tenantId } }),
        this.prisma.chatSimpleService.findMany({ where: { tenantId } }),
        this.prisma.chatWebPage.findMany({
          where: { tenantId },
          select: { id: true, url: true, included: true },
        }),
        this.prisma.chatSettings.findUnique({
          where: { tenantId },
          select: { allowedOrigins: true },
        }),
        this.prisma.tenant.findUnique({
          where: { id: tenantId },
          select: { features: true },
        }),
      ],
    );
    return {
      webPages: new Map(webPages.map((row) => [row.id, webPageFields(row)])),
      allowedOrigins: new Set(settings?.allowedOrigins ?? []),
      hasSimpleServices: hasSimpleServices(tenant?.features ?? []),
      questions: new Map(questions.map((row) => [row.id, questionFields(row)])),
      services: new Map(services.map((row) => [row.id, serviceFields(row)])),
    };
  }

  private async pendingSet(tenantId: string, id: string) {
    const set = await this.prisma.chatChangeSet.findFirst({
      where: { id, tenantId },
    });
    if (!set) throw new NotFoundException(apiError('changeSetNotFound'));
    if (set.status !== 'pending') {
      throw new ConflictException(
        apiError('changeSetNotPending', { status: set.status }),
      );
    }
    return set;
  }

  private async refuseNotPending(tenantId: string, id: string): Promise<never> {
    const set = await this.prisma.chatChangeSet.findFirst({
      where: { id, tenantId },
      select: { status: true },
    });
    if (!set) throw new NotFoundException(apiError('changeSetNotFound'));
    if (set.status === 'pending') {
      throw new ConflictException(apiError('changeSetChangedSince'));
    }
    throw new ConflictException(
      apiError('changeSetDecided', { status: set.status }),
    );
  }

  private async rejectOld(tenantId: string): Promise<void> {
    const { count } = await this.prisma.chatChangeSet.updateMany({
      where: {
        tenantId,
        status: 'pending',
        createdAt: { lt: new Date(Date.now() - PENDING_DAYS * DAY_MS) },
      },
      data: { status: 'rejected', decidedAt: new Date() },
    });
    if (count > 0) {
      this.logger.log({ event: 'chat_change_sets_expired', tenantId, count });
    }
  }
}

/** The question or service a draft changes, as it is now; null for a new one or one gone */
function nowOf(draft: ChatDraftInput, current: Current): Fields | null {
  switch (draft.action) {
    case 'createQuestion':
    case 'createService':
    case 'addWebPage':
      return null;
    case 'updateQuestion':
    case 'deleteQuestion':
      return current.questions.get(draft.questionId) ?? null;
    case 'updateService':
    case 'deleteService':
      return current.services.get(draft.serviceId) ?? null;
    case 'updateWebPage':
    case 'deleteWebPage':
      return current.webPages.get(draft.pageId) ?? null;
  }
}

/** A stored payload, parsed again: it was validated with this schema when drafted */
const payloadOf = (draft: { payload: Prisma.JsonValue }): ChatDraftInput =>
  ChatDraftInputSchema.parse(draft.payload);

const beforeOf = (draft: { before: Prisma.JsonValue }): Fields | null =>
  ChatDraftBeforeSchema.parse(draft.before);
