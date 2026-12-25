import type { Prisma } from '@prisma/client';
import type { TradeInDevice } from '@tradeloom/contracts';
import {
  entityChain,
  resolveTradeInQuestions,
  type TradeInQuestionSource,
} from '../utils/trade-in';
import type { PrismaService } from './prisma.service';

/** The rounding step a tenant without trade-in settings uses (kr). */
export const DEFAULT_TRADE_IN_ROUNDING_STEP = 10;

const questionSourceInclude = {
  scopes: { select: { entityId: true } },
  answers: {
    orderBy: [{ position: 'desc' }, { id: 'asc' }],
    include: {
      scopes: { select: { entityId: true } },
      deductions: { select: { entityId: true, deductionPercent: true } },
    },
  },
} satisfies Prisma.TradeInQuestionInclude;

type QuestionSourceRow = Prisma.TradeInQuestionGetPayload<{
  include: typeof questionSourceInclude;
}>;

const toQuestionSource = (row: QuestionSourceRow): TradeInQuestionSource => ({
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
});

/**
 * One device as the store's trade-in picker asks it: the asked attributes (colour)
 * with the device's own values, its base prices per storage size, and the questions
 * with the percentages that apply to it. The one builder: the Trade-in preview
 * (entity-service), the store's `trade_in` entries (integration-service sync
 * data) and the chat's trade-in estimate (chat-service's knowledge copy). Null when the entity is not the tenant's.
 */
export async function loadTradeInDevice(
  prisma: PrismaService,
  tenantId: string,
  entityId: string,
): Promise<TradeInDevice | null> {
  const entity = await prisma.entity.findFirst({
    where: { id: entityId, tenantId },
    select: { id: true },
  });
  if (!entity) return null;

  // The tenant's tree, to find the entity's ancestors; never capped
  const [tree, questions, prices, settings, attributes] = await Promise.all([
    prisma.entity.findMany({
      where: { tenantId },
      select: { id: true, parentId: true },
    }),
    prisma.tradeInQuestion.findMany({
      where: { tenantId },
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
      include: questionSourceInclude,
    }),
    prisma.tradeInBasePrice.findMany({
      where: { tenantId, entityId },
      include: { attributeValue: true },
    }),
    prisma.tradeInSettings.findUnique({ where: { tenantId } }),
    // Asked attributes (colour) and the storage attribute, with the device's values
    prisma.entityAttribute.findMany({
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
    roundingStep: settings?.roundingStep ?? DEFAULT_TRADE_IN_ROUNDING_STEP,
    // An attribute the device has no values of is not asked
    attributes: attributes
      .filter((a) => !a.isTradeinKey && a.values.length > 0)
      .map((a) => ({ key: a.key, label: a.name, values: a.values })),
    storageLabel: attributes.find((a) => a.isTradeinKey)?.name ?? null,
    prices: prices
      .sort(
        (a, b) =>
          (b.attributeValue?.position ?? 0) - (a.attributeValue?.position ?? 0),
      )
      .map((row) => ({
        attributeValueId: row.attributeValueId,
        storage: row.attributeValue?.label ?? null,
        price: Number(row.price),
      })),
    questions: resolveTradeInQuestions(questions.map(toQuestionSource), chain),
  };
}

/** The tenant's devices with a trade-in base price: those with a store trade-in entry. */
export async function tradeInDeviceIds(
  prisma: PrismaService,
  tenantId: string,
): Promise<string[]> {
  const rows = await prisma.tradeInBasePrice.findMany({
    where: { tenantId },
    select: { entityId: true },
    distinct: ['entityId'],
  });
  return rows.map((row) => row.entityId);
}
