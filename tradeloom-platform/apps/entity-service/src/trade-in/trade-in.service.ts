import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  DEFAULT_TRADE_IN_ROUNDING_STEP,
  EventBusService,
  entityChain,
  loadTradeInDevice,
  tradeInDeviceIds,
  toSlug,
  apiError,
} from '@app/shared';
import type {
  CreateTradeInQuestionDto,
  SaveTradeInSettingsDto,
  TradeInAnswerInput,
  TradeInDevice,
  TradeInEntityRef,
  TradeInQuestionResponse,
  TradeInSettingsResponse,
  UpdateTradeInQuestionDto,
} from '@app/shared';

const entityRef = {
  select: { id: true, name: true, slug: true },
} satisfies Prisma.EntityDefaultArgs;

const questionInclude = {
  scopes: { include: { entity: entityRef } },
  answers: {
    orderBy: [{ position: 'desc' }, { id: 'asc' }],
    include: {
      scopes: { include: { entity: entityRef } },
      deductions: { include: { entity: entityRef } },
    },
  },
} satisfies Prisma.TradeInQuestionInclude;
type QuestionRow = Prisma.TradeInQuestionGetPayload<{
  include: typeof questionInclude;
}>;

const questionOrder = [
  { position: 'desc' },
  { id: 'asc' },
] satisfies Prisma.TradeInQuestionOrderByWithRelationInput[];

const byName = (a: TradeInEntityRef, b: TradeInEntityRef) =>
  a.name.localeCompare(b.name);

function toResponse(row: QuestionRow): TradeInQuestionResponse {
  return {
    id: row.id,
    key: row.key,
    label: row.label,
    multiple: row.multiple,
    appliesToAll: row.appliesToAll,
    position: row.position,
    entities: row.scopes.map((scope) => scope.entity).sort(byName),
    answers: row.answers.map((answer) => ({
      id: answer.id,
      key: answer.key,
      label: answer.label,
      deductionPercent: Number(answer.deductionPercent),
      appliesToAll: answer.appliesToAll,
      entities: answer.scopes.map((scope) => scope.entity).sort(byName),
      deductions: answer.deductions
        .map((d) => ({
          entity: d.entity,
          deductionPercent: Number(d.deductionPercent),
        }))
        .sort((a, b) => byName(a.entity, b.entity)),
    })),
  };
}

/** A key for a new answer from its label, unique among the question's keys. */
export function answerKey(label: string, taken: Set<string>): string {
  const base = toSlug(label).replace(/-/g, '_') || 'answer';
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
  taken.add(key);
  return key;
}

/**
 * Trade-in questions, their answers and percentages, the rounding setting, and one
 * device resolved (docs/design/trade-in.md). Base prices: TradeInPriceService.
 */
@Injectable()
export class TradeInService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  /**
   * The priced devices whose trade-in entries show a question, before or after a
   * change: every one when it is asked everywhere, else those under its entities.
   */
  private async devicesAsked(
    tenantId: string,
    versions: { appliesToAll: boolean; entityIds: string[] }[],
  ): Promise<string[]> {
    const deviceIds = await tradeInDeviceIds(this.prisma, tenantId);
    if (versions.some((version) => version.appliesToAll)) return deviceIds;
    const scope = new Set(versions.flatMap((version) => version.entityIds));
    if (scope.size === 0) return [];
    const tree = await this.prisma.entity.findMany({
      where: { tenantId },
      select: { id: true, parentId: true },
    });
    const parentOf = new Map(tree.map((e) => [e.id, e.parentId]));
    return deviceIds.filter((id) =>
      entityChain(id, (entityId) => parentOf.get(entityId)).some((entityId) =>
        scope.has(entityId),
      ),
    );
  }

  // Every priced device's trade-in entry (the rounding step, the question order)
  private async resyncAll(tenantId: string, cause: string): Promise<void> {
    await this.eventBus.resyncTradeIns(
      tenantId,
      await this.devicesAsked(tenantId, [
        { appliesToAll: true, entityIds: [] },
      ]),
      cause,
    );
  }

  private async resyncQuestion(
    tenantId: string,
    questionId: string,
    versions: { appliesToAll: boolean; entityIds: string[] }[],
  ): Promise<void> {
    await this.eventBus.resyncTradeIns(
      tenantId,
      await this.devicesAsked(tenantId, versions),
      `trade_in_question:${questionId}`,
    );
  }

  // ==================== Settings ====================

  async getSettings(tenantId: string): Promise<TradeInSettingsResponse> {
    const settings = await this.prisma.tradeInSettings.findUnique({
      where: { tenantId },
    });
    return {
      roundingStep: settings?.roundingStep ?? DEFAULT_TRADE_IN_ROUNDING_STEP,
    };
  }

  async saveSettings(
    tenantId: string,
    dto: SaveTradeInSettingsDto,
  ): Promise<TradeInSettingsResponse> {
    const saved = await this.prisma.tradeInSettings.upsert({
      where: { tenantId },
      create: { tenantId, roundingStep: dto.roundingStep },
      update: { roundingStep: dto.roundingStep },
    });
    await this.resyncAll(tenantId, 'trade_in_settings');
    return { roundingStep: saved.roundingStep };
  }

  // ==================== Questions ====================

  async findAll(tenantId: string): Promise<TradeInQuestionResponse[]> {
    // Never capped: a shop has a handful of questions, and the picker needs them all
    const rows = await this.prisma.tradeInQuestion.findMany({
      where: { tenantId },
      orderBy: questionOrder,
      include: questionInclude,
    });
    return rows.map(toResponse);
  }

  private async findOneRow(tenantId: string, id: string): Promise<QuestionRow> {
    const row = await this.prisma.tradeInQuestion.findFirst({
      where: { id, tenantId },
      include: questionInclude,
    });
    if (!row) throw new NotFoundException(apiError('tradeInQuestionNotFound'));
    return row;
  }

  async create(
    tenantId: string,
    dto: CreateTradeInQuestionDto,
  ): Promise<TradeInQuestionResponse> {
    await this.checkQuestion(tenantId, dto);
    const taken = await this.prisma.tradeInQuestion.findFirst({
      where: { tenantId, key: dto.key },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(
        apiError('tradeInQuestionKeyTaken', { key: dto.key }),
      );
    }
    const id = await this.prisma.$transaction(async (tx) => {
      // New questions go last: the list shows the highest position first
      const lowest = await tx.tradeInQuestion.findFirst({
        where: { tenantId },
        orderBy: { position: 'asc' },
        select: { position: true },
      });
      const question = await tx.tradeInQuestion.create({
        data: {
          tenantId,
          key: dto.key,
          label: dto.label,
          multiple: dto.multiple,
          appliesToAll: dto.appliesToAll,
          position: lowest ? lowest.position - 1 : 0,
        },
      });
      await this.writeScopesAndAnswers(tx, tenantId, question.id, dto, []);
      return question.id;
    });
    await this.resyncQuestion(tenantId, id, [dto]);
    return toResponse(await this.findOneRow(tenantId, id));
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateTradeInQuestionDto,
  ): Promise<TradeInQuestionResponse> {
    const existing = await this.findOneRow(tenantId, id);
    await this.checkQuestion(tenantId, dto);
    const savedIds = new Set(existing.answers.map((answer) => answer.id));
    const unknown = dto.answers.filter((a) => a.id && !savedIds.has(a.id));
    if (unknown.length) {
      throw new BadRequestException(
        apiError('tradeInAnswersNotOnQuestion', {
          answers: unknown.map((a) => a.label).join(', '),
        }),
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.tradeInQuestion.update({
        where: { id: existing.id },
        data: {
          label: dto.label,
          multiple: dto.multiple,
          appliesToAll: dto.appliesToAll,
        },
      });
      await this.writeScopesAndAnswers(
        tx,
        tenantId,
        existing.id,
        dto,
        existing.answers.map((answer) => ({ id: answer.id, key: answer.key })),
      );
    });
    await this.resyncQuestion(tenantId, id, [
      {
        appliesToAll: existing.appliesToAll,
        entityIds: existing.scopes.map((scope) => scope.entityId),
      },
      dto,
    ]);
    return toResponse(await this.findOneRow(tenantId, id));
  }

  async reorder(
    tenantId: string,
    ids: string[],
  ): Promise<TradeInQuestionResponse[]> {
    const totalItems = ids.length;
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.tradeInQuestion.updateMany({
          where: { id, tenantId },
          data: { position: totalItems - 1 - index },
        }),
      ),
    );
    await this.resyncAll(tenantId, 'trade_in_question_order');
    return this.findAll(tenantId);
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    const existing = await this.findOneRow(tenantId, id);
    // Its answers, limits and percentages go with it (database cascade)
    await this.prisma.tradeInQuestion.deleteMany({
      where: { id: existing.id, tenantId },
    });
    await this.resyncQuestion(tenantId, id, [
      {
        appliesToAll: existing.appliesToAll,
        entityIds: existing.scopes.map((scope) => scope.entityId),
      },
    ]);
    return { success: true };
  }

  /** Entities named anywhere in the question exist in the tenant, none twice per list. */
  private async checkQuestion(
    tenantId: string,
    dto: UpdateTradeInQuestionDto,
  ): Promise<void> {
    const problems: string[] = [];
    const lists: [string, string[]][] = [
      ['the question', dto.entityIds],
      ...dto.answers.flatMap((answer): [string, string[]][] => [
        [`"${answer.label}"`, answer.entityIds],
        [
          `the percentages of "${answer.label}"`,
          answer.deductions.map((d) => d.entityId),
        ],
      ]),
    ];
    for (const [where, ids] of lists) {
      if (new Set(ids).size !== ids.length) {
        problems.push(`${where} names an entity twice`);
      }
    }
    const labels = dto.answers.map((a) => a.label.toLowerCase());
    if (new Set(labels).size !== labels.length) {
      problems.push('two answers have the same label');
    }
    const named = [...new Set(lists.flatMap(([, ids]) => ids))];
    if (named.length) {
      const found = await this.prisma.entity.count({
        where: { tenantId, id: { in: named } },
      });
      if (found !== named.length) {
        problems.push(`${named.length - found} entities not found`);
      }
    }
    if (problems.length) throw new BadRequestException(problems.join('; '));
  }

  /**
   * Replaces the question's entity limits and its answers with the request's lists:
   * answers left out are deleted, saved ones keep their key, new ones get one.
   */
  private async writeScopesAndAnswers(
    tx: Prisma.TransactionClient,
    tenantId: string,
    questionId: string,
    dto: UpdateTradeInQuestionDto,
    savedAnswers: { id: string; key: string }[],
  ): Promise<void> {
    await tx.tradeInQuestionEntity.deleteMany({
      where: { tenantId, questionId },
    });
    await tx.tradeInQuestionEntity.createMany({
      data: dto.entityIds.map((entityId) => ({
        tenantId,
        questionId,
        entityId,
      })),
    });

    const keptIds = dto.answers.flatMap((answer) => answer.id ?? []);
    await tx.tradeInAnswer.deleteMany({
      where: { tenantId, questionId, id: { notIn: keptIds } },
    });
    const taken = new Set(
      savedAnswers.filter((a) => keptIds.includes(a.id)).map((a) => a.key),
    );
    const total = dto.answers.length;
    await Promise.all(
      dto.answers.map((answer, index) =>
        this.writeAnswer(tx, tenantId, questionId, answer, {
          position: total - 1 - index,
          key: answer.id ? undefined : answerKey(answer.label, taken),
        }),
      ),
    );
  }

  private async writeAnswer(
    tx: Prisma.TransactionClient,
    tenantId: string,
    questionId: string,
    answer: TradeInAnswerInput,
    { position, key }: { position: number; key: string | undefined },
  ): Promise<void> {
    const columns = {
      label: answer.label,
      deductionPercent: answer.deductionPercent,
      appliesToAll: answer.appliesToAll,
      position,
    };
    const answerId = answer.id
      ? (
          await tx.tradeInAnswer.update({
            where: { id: answer.id },
            data: columns,
          })
        ).id
      : (
          await tx.tradeInAnswer.create({
            data: { ...columns, tenantId, questionId, key: key ?? 'answer' },
          })
        ).id;
    await tx.tradeInAnswerEntity.deleteMany({ where: { tenantId, answerId } });
    await tx.tradeInAnswerEntity.createMany({
      data: answer.entityIds.map((entityId) => ({
        tenantId,
        answerId,
        entityId,
      })),
    });
    await tx.tradeInDeduction.deleteMany({ where: { tenantId, answerId } });
    await tx.tradeInDeduction.createMany({
      data: answer.deductions.map((d) => ({
        tenantId,
        answerId,
        entityId: d.entityId,
        deductionPercent: d.deductionPercent,
      })),
    });
  }

  // ==================== One device ====================

  /** What the device's picker shows: its prices and its questions, resolved for it. */
  async device(tenantId: string, entityId: string): Promise<TradeInDevice> {
    const device = await loadTradeInDevice(this.prisma, tenantId, entityId);
    if (!device) throw new NotFoundException(apiError('entityNotFound'));
    return device;
  }
}
