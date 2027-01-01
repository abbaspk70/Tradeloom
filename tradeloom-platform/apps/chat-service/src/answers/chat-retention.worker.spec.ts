import type { PrismaService } from '@app/shared';
import { ChatRetentionWorker } from './chat-retention.worker';

describe('ChatRetentionWorker.deleteOld', () => {
  const prisma = {
    $executeRaw: jest.fn().mockResolvedValue(3),
    chatUsage: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    chatMonth: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    chatDemoInterest: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    chatDemoLink: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
  const worker = new ChatRetentionWorker(prisma as unknown as PrismaService);

  afterAll(() => worker.onModuleDestroy());

  it('deletes conversations past each shop’s days (90 without settings) and usage and statistics older than a year', async () => {
    await worker.deleteOld(new Date('2026-12-24T03:00:00Z'));
    const [strings, ...values] = prisma.$executeRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = strings.join('?');
    expect(sql).toContain('DELETE FROM "ChatConversation"');
    expect(sql).toContain('"conversationDays"');
    // A lead's later status change keeps its conversation (and the lead) longer
    expect(sql).toContain('MAX(l."statusChangedAt")');
    expect(values).toEqual([new Date('2026-12-24T03:00:00Z'), 90]);
    expect(prisma.chatUsage.deleteMany).toHaveBeenCalledWith({
      where: { month: { lt: '2025-12' } },
    });
    expect(prisma.chatMonth.deleteMany).toHaveBeenCalledWith({
      where: { month: { lt: '2025-12' } },
    });
    // A handed-over demo's link and requests (go-to-market.md → M3b)
    const handedOver = { where: { tenant: { demoUntil: null } } };
    expect(prisma.chatDemoInterest.deleteMany).toHaveBeenCalledWith(handedOver);
    expect(prisma.chatDemoLink.deleteMany).toHaveBeenCalledWith(handedOver);
  });
});
