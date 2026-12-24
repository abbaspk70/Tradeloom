import type { PrismaService } from '@app/shared';
import { MAX_CHAT_QUESTIONS } from '@app/shared';
import { ChatQuestionService } from './chat-question.service';

describe('ChatQuestionService', () => {
  const at = new Date('2026-12-24T10:00:00Z');
  const row = {
    id: 'q1',
    tenantId: 't1',
    question: 'Behöver jag boka tid?',
    answer: 'Nej, vi har drop-in.',
    createdAt: at,
    updatedAt: at,
  };
  const tx = {
    chatQuestion: {
      create: jest.fn(),
      updateMany: jest.fn(),
      findFirstOrThrow: jest.fn(),
      deleteMany: jest.fn(),
    },
    chatKnowledge: { create: jest.fn(), deleteMany: jest.fn() },
  };
  const prisma = {
    chatQuestion: { findMany: jest.fn(), count: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const service = new ChatQuestionService(prisma as unknown as PrismaService);
  const dto = { question: row.question, answer: row.answer };
  const fact = {
    tenantId: 't1',
    sourceType: 'faq',
    sourceId: 'q1',
    groupId: null,
    title: row.question,
    body: row.answer,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatQuestion.count.mockResolvedValue(0);
    tx.chatQuestion.create.mockResolvedValue(row);
    tx.chatQuestion.updateMany.mockResolvedValue({ count: 1 });
    tx.chatQuestion.findFirstOrThrow.mockResolvedValue(row);
    tx.chatQuestion.deleteMany.mockResolvedValue({ count: 1 });
  });

  it('lists the shop’s questions only, oldest first', async () => {
    prisma.chatQuestion.findMany.mockResolvedValue([row]);
    expect(await service.list('t1')).toEqual([
      {
        id: 'q1',
        question: row.question,
        answer: row.answer,
        createdAt: at.toISOString(),
        updatedAt: at.toISOString(),
      },
    ]);
    expect(prisma.chatQuestion.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  });

  it('writes the question and its fact together', async () => {
    await service.create('t1', dto);
    expect(tx.chatQuestion.create).toHaveBeenCalledWith({
      data: { tenantId: 't1', ...dto },
    });
    expect(tx.chatKnowledge.create).toHaveBeenCalledWith({ data: fact });
  });

  it('refuses more than the limit (409)', async () => {
    prisma.chatQuestion.count.mockResolvedValue(MAX_CHAT_QUESTIONS);
    await expect(service.create('t1', dto)).rejects.toMatchObject({
      status: 409,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('replaces the fact on an update, scoped to the shop', async () => {
    await service.update('t1', 'q1', dto);
    expect(tx.chatQuestion.updateMany).toHaveBeenCalledWith({
      where: { id: 'q1', tenantId: 't1' },
      data: dto,
    });
    expect(tx.chatKnowledge.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', sourceType: 'faq', sourceId: 'q1' },
    });
    expect(tx.chatKnowledge.create).toHaveBeenCalledWith({ data: fact });
  });

  it('answers 404 for another shop’s question and changes no fact', async () => {
    tx.chatQuestion.updateMany.mockResolvedValue({ count: 0 });
    tx.chatQuestion.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.update('t1', 'other', dto)).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.delete('t1', 'other')).rejects.toMatchObject({
      status: 404,
    });
    expect(tx.chatKnowledge.deleteMany).not.toHaveBeenCalled();
    expect(tx.chatKnowledge.create).not.toHaveBeenCalled();
  });

  it('deletes the question and its fact', async () => {
    expect(await service.delete('t1', 'q1')).toEqual({ success: true });
    expect(tx.chatKnowledge.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', sourceType: 'faq', sourceId: 'q1' },
    });
  });
});
