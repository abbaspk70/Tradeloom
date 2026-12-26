import type { PrismaService } from '@app/shared';
import { ChatStatisticsService, lastMonths } from './chat-statistics.service';
import { countMonth } from './chat-month';

describe('lastMonths', () => {
  it('counts back from this month across a new year', () => {
    expect(lastMonths(3, new Date('2027-02-15T12:00:00Z'))).toEqual([
      '2027-02',
      '2027-01',
      '2026-12',
    ]);
  });
});

describe('countMonth', () => {
  const client = { chatMonth: { upsert: jest.fn() } };

  beforeEach(() => jest.clearAllMocks());

  it('adds the non-zero counts to the shop’s month', async () => {
    await countMonth(
      client as never,
      't1',
      { conversations: 1, notAnswered: 0, leads: 2 },
      new Date('2026-12-25T10:00:00Z'),
    );
    expect(client.chatMonth.upsert).toHaveBeenCalledWith({
      where: { tenantId_month: { tenantId: 't1', month: '2026-12' } },
      create: { tenantId: 't1', month: '2026-12', conversations: 1, leads: 2 },
      update: { conversations: { increment: 1 }, leads: { increment: 2 } },
    });
  });

  it('writes nothing when nothing counts', async () => {
    await countMonth(client as never, 't1', { handedOff: 0 });
    expect(client.chatMonth.upsert).not.toHaveBeenCalled();
  });
});

describe('ChatStatisticsService', () => {
  const prisma = {
    tenant: { findUniqueOrThrow: jest.fn() },
    chatUsage: { groupBy: jest.fn() },
    chatMonth: { findMany: jest.fn() },
    messagePack: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { messages: 500 } }),
    },
  };
  const service = new ChatStatisticsService(prisma as unknown as PrismaService);

  it('gives twelve months of the shop, this one first, zeros where nothing happened', async () => {
    const [thisMonth, lastMonth] = lastMonths(2);
    prisma.tenant.findUniqueOrThrow.mockResolvedValue({ chatMessages: 1000 });
    prisma.chatUsage.groupBy.mockResolvedValue([
      { month: thisMonth, _sum: { messages: 42 } },
    ]);
    prisma.chatMonth.findMany.mockResolvedValue([
      {
        month: lastMonth,
        conversations: 7,
        notAnswered: 2,
        handedOff: 3,
        overAllowance: 0,
        leads: 1,
        leadsContacted: 1,
        alertedPercent: 80,
      },
    ]);
    const result = await service.statistics('t1');
    expect(prisma.chatMonth.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', month: { in: lastMonths(12) } },
    });
    expect(prisma.chatUsage.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', month: { in: lastMonths(12) } },
      }),
    );
    // The plan's 1,000 and 500 extra messages bought this month
    expect(result.allowance).toBe(1500);
    expect(result.months).toHaveLength(12);
    expect(result.months[0]).toEqual({
      month: thisMonth,
      answered: 42,
      conversations: 0,
      notAnswered: 0,
      handedOff: 0,
      overAllowance: 0,
      leads: 0,
      leadsContacted: 0,
    });
    expect(result.months[1]).toMatchObject({
      answered: 0,
      conversations: 7,
      leadsContacted: 1,
    });
    expect(result.months[1]).not.toHaveProperty('alertedPercent');
  });
});
