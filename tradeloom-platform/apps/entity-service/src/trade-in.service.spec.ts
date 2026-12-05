import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { UpdateTradeInQuestionDto } from '@app/shared';
import { TradeInService, answerKey } from './trade-in.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const QUESTION = '22222222-2222-4222-8222-222222222222';
const SAVED_ANSWER = '33333333-3333-4333-8333-333333333333';
const APPLE = '44444444-4444-4444-8444-444444444444';

const answerInput = (
  more: Partial<UpdateTradeInQuestionDto['answers'][0]>,
) => ({
  label: 'Sprucken',
  deductionPercent: 35,
  appliesToAll: true,
  entityIds: [],
  deductions: [],
  ...more,
});

const savedQuestion = {
  id: QUESTION,
  key: 'screen',
  label: 'Skärm',
  multiple: false,
  appliesToAll: true,
  position: 0,
  scopes: [],
  answers: [
    {
      id: SAVED_ANSWER,
      key: 'som_ny',
      label: 'Som ny',
      deductionPercent: '0',
      appliesToAll: true,
      scopes: [],
      deductions: [],
    },
  ],
};

describe('answerKey', () => {
  it('makes a key from the label, unique among the taken ones', () => {
    const taken = new Set(['sprucken']);
    expect(answerKey('Sprucken', taken)).toBe('sprucken_2');
    expect(answerKey('Sprucken', taken)).toBe('sprucken_3');
    expect(answerKey('Skärm sprucken', taken)).toBe('skarm_sprucken');
    expect(answerKey('!!!', new Set())).toBe('answer');
  });
});

describe('TradeInService', () => {
  let tx: Record<string, Record<string, jest.Mock>>;
  let prisma: Record<string, unknown>;
  let service: TradeInService;

  beforeEach(() => {
    const model = () => ({
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    });
    tx = {
      tradeInQuestion: { update: jest.fn() },
      tradeInQuestionEntity: model(),
      tradeInAnswer: {
        ...model(),
        update: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve({ id: where.id }),
        ),
        create: jest.fn().mockResolvedValue({ id: 'new-answer' }),
      },
      tradeInAnswerEntity: model(),
      tradeInDeduction: model(),
    };
    prisma = {
      tradeInQuestion: {
        findFirst: jest.fn().mockResolvedValue(savedQuestion),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      entity: { count: jest.fn().mockResolvedValue(1) },
      $transaction: jest.fn((run: (client: unknown) => Promise<unknown>) =>
        run(tx),
      ),
    };
    service = new TradeInService(prisma as unknown as PrismaService);
  });

  const update = (answers: UpdateTradeInQuestionDto['answers']) =>
    service.update(TENANT, QUESTION, {
      label: 'Skärm',
      multiple: false,
      appliesToAll: true,
      entityIds: [],
      answers,
    });

  it('keeps saved answers, adds new ones with a key, deletes the rest, in order', async () => {
    await update([
      answerInput({ label: 'Sprucken' }),
      answerInput({ id: SAVED_ANSWER, label: 'Som ny', deductionPercent: 0 }),
    ]);

    expect(tx.tradeInAnswer.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        questionId: QUESTION,
        id: { notIn: [SAVED_ANSWER] },
      },
    });
    expect(tx.tradeInAnswer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: TENANT,
        questionId: QUESTION,
        key: 'sprucken',
        position: 1,
      }) as unknown,
    });
    expect(tx.tradeInAnswer.update).toHaveBeenCalledWith({
      where: { id: SAVED_ANSWER },
      data: expect.objectContaining({
        label: 'Som ny',
        position: 0,
      }) as unknown,
    });
  });

  it('writes an answer’s limits and percentages scoped to the tenant', async () => {
    await update([
      answerInput({
        id: SAVED_ANSWER,
        appliesToAll: false,
        entityIds: [APPLE],
        deductions: [{ entityId: APPLE, deductionPercent: 40 }],
      }),
    ]);

    expect(tx.tradeInAnswerEntity.createMany).toHaveBeenCalledWith({
      data: [{ tenantId: TENANT, answerId: SAVED_ANSWER, entityId: APPLE }],
    });
    expect(tx.tradeInDeduction.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenantId: TENANT,
          answerId: SAVED_ANSWER,
          entityId: APPLE,
          deductionPercent: 40,
        },
      ],
    });
  });

  it('refuses an answer id from another question', async () => {
    await expect(
      update([answerInput({ id: '55555555-5555-4555-8555-555555555555' })]),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses entities outside the tenant and duplicates', async () => {
    (prisma.entity as { count: jest.Mock }).count.mockResolvedValue(0);
    await expect(
      update([answerInput({ appliesToAll: false, entityIds: [APPLE] })]),
    ).rejects.toThrow('1 entities not found');

    await expect(
      update([answerInput({ entityIds: [APPLE, APPLE] })]),
    ).rejects.toThrow('names an entity twice');
  });

  it('deletes only a question of the tenant', async () => {
    const tradeInQuestion = prisma.tradeInQuestion as { deleteMany: jest.Mock };
    tradeInQuestion.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.delete(TENANT, QUESTION)).rejects.toThrow('not found');
    expect(tradeInQuestion.deleteMany).toHaveBeenCalledWith({
      where: { id: QUESTION, tenantId: TENANT },
    });
  });
});

describe('TradeInService.device', () => {
  it('asks the device’s attributes first, then storage, then the questions', async () => {
    const entityAttribute = {
      findMany: jest.fn().mockResolvedValue([
        {
          key: 'color',
          name: 'Färg',
          isTradeinKey: false,
          values: [{ value: 'black', label: 'Svart' }],
        },
        // The device has no material values: not asked
        { key: 'material', name: 'Material', isTradeinKey: false, values: [] },
        {
          key: 'storage',
          name: 'Lagring',
          isTradeinKey: true,
          values: [{ value: '128', label: '128 GB' }],
        },
      ]),
    };
    const prisma = {
      entity: {
        findFirst: jest.fn().mockResolvedValue({ id: 'iphone-15' }),
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'iphone-15', parentId: null }]),
      },
      tradeInQuestion: { findMany: jest.fn().mockResolvedValue([]) },
      tradeInBasePrice: {
        findMany: jest.fn().mockResolvedValue([
          {
            attributeValueId: 'v128',
            attributeValue: { label: '128 GB', position: 1 },
            price: '4200',
          },
        ]),
      },
      tradeInSettings: { findUnique: jest.fn().mockResolvedValue(null) },
      entityAttribute,
    };
    const service = new TradeInService(prisma as unknown as PrismaService);

    const device = await service.device(TENANT, 'iphone-15');

    expect(device).toEqual({
      roundingStep: 10,
      attributes: [
        {
          key: 'color',
          label: 'Färg',
          values: [{ value: 'black', label: 'Svart' }],
        },
      ],
      storageLabel: 'Lagring',
      prices: [{ attributeValueId: 'v128', storage: '128 GB', price: 4200 }],
      questions: [],
    });
    // Only the device's own values, of the tenant's asked or storage attributes
    expect(entityAttribute.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: TENANT,
          OR: [{ tradeInAsked: true }, { isTradeinKey: true }],
        },
      }) as unknown,
    );
  });
});
