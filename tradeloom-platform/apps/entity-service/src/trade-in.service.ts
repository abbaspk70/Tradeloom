import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  entityChain,
  resolveTradeInQuestions,
  toSlug,
} from '@app/shared';
import type {
  CreateTradeInQuestionDto,
  SaveTradeInSettingsDto,
  TradeInAnswerInput,
  TradeInDevice,
  TradeInEntityRef,
  TradeInQuestionResponse,
  TradeInQuestionSource,
  TradeInSettingsResponse,
  UpdateTradeInQuestionDto,
} from '@app/shared';

const DEFAULT_ROUNDING_STEP = 10;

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

function toSource(row: QuestionRow): TradeInQuestionSource {
  return {
    key: row.key,
    label: row.label,
    multiple: row.multiple,
    appliesToAll: row.appliesToAll,
    entityIds: row.scopes.map((scope) => scope.entityId),
    answers: row.answers.map((answer) => ({
      key: answer.key,
      label: answer.label,
      deductionPercent: Number(answer.deductionPercent),
      appliesToAll: answer.appliesToAll,
      entityIds: answer.scopes.map((scope) => scope.entityId),
      deductions: answer.deductions.map((d) => ({
        entityId: d.entityId,
        deductionPercent: Number(d.deductionPercent),
      })),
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
  constructor(private readonly prisma: PrismaService) {}

  // ==================== Settings ====================

  async getSettings(tenantId: string): Promise<TradeInSettingsResponse> {
    const settings = await this.prisma.tradeInSettings.findUnique({
      where: { tenantId },
    });
    return { roundingStep: settings?.roundingStep ?? DEFAULT_ROUNDING_STEP };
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
    if (!row) throw new NotFoundException(`Trade-in question ${id} not found`);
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
        `A trade-in question with key "${dto.key}" already exists`,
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
        `Answers not on this question: ${unknown.map((a) => a.label).join(', ')}`,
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
    return this.findAll(tenantId);
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    // Its answers, limits and percentages go with it (database cascade)
    const { count } = await this.prisma.tradeInQuestion.deleteMany({
      where: { id, tenantId },
    });
    if (!count)
      throw new NotFoundException(`Trade-in question ${id} not found`);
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
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
      select: { id: true },
    });
    if (!entity) throw new NotFoundException(`Entity ${entityId} not found`);

    // The tenant's tree, to find the entity's ancestors; never capped
    const [tree, questions, prices, settings, attributes] = await Promise.all([
      this.prisma.entity.findMany({
        where: { tenantId },
        select: { id: true, parentId: true },
      }),
      this.prisma.tradeInQuestion.findMany({
        where: { tenantId },
        orderBy: questionOrder,
        include: questionInclude,
      }),
      this.prisma.tradeInBasePrice.findMany({
        where: { tenantId, entityId },
        include: { attributeValue: true },
      }),
      this.getSettings(tenantId),
      // Asked attributes (colour) and the storage attribute, with the device's values
      this.prisma.entityAttribute.findMany({
        where: {
          tenantId,
          OR: [{ tradeInAsked: true }, { isTradeinKey: true }],
        },
        orderBy: [{ position: 'desc' }, { id: 'asc' }],
        select: {
          key: true,
          name: true,
          isTradeinKey: true,
          values: {
            where: { entityAttributeValues: { some: { entityId } } },
            orderBy: [{ position: 'desc' }, { id: 'asc' }],
            select: { value: true, label: true },
          },
        },
      }),
    ]);
    const parentOf = new Map(tree.map((e) => [e.id, e.parentId]));
    const chain = entityChain(entityId, (id) => parentOf.get(id));

    return {
      roundingStep: settings.roundingStep,
      // An attribute the device has no values of is not asked
      attributes: attributes
        .filter((a) => !a.isTradeinKey && a.values.length > 0)
        .map((a) => ({ key: a.key, label: a.name, values: a.values })),
      storageLabel: attributes.find((a) => a.isTradeinKey)?.name ?? null,
      prices: prices
        .sort(
          (a, b) =>
            (b.attributeValue?.position ?? 0) -
            (a.attributeValue?.position ?? 0),
        )
        .map((row) => ({
          attributeValueId: row.attributeValueId,
          storage: row.attributeValue?.label ?? null,
          price: Number(row.price),
        })),
      questions: resolveTradeInQuestions(questions.map(toSource), chain),
    };
  }
}
