import type { EmailOutbox, PrismaService } from '@app/shared';
import {
  ChatWeeklySummary,
  hadVisitors,
  summaryWeek,
} from './chat-weekly-summary.worker';

describe('summaryWeek', () => {
  it('is the Monday-to-Sunday week before the run, on the shop’s clock', () => {
    // Monday 28 December, 06:00 UTC (07:00 in Sweden); the week starts at Swedish midnight
    expect(summaryWeek(new Date('2026-12-28T06:00:00Z'))).toEqual({
      start: new Date('2026-12-20T23:00:00Z'),
      end: new Date('2026-12-27T23:00:00Z'),
      from: '2026-12-21',
      to: '2026-12-27',
    });
  });

  it('gives the last whole week on any other day too', () => {
    // Sunday 3 January 22:59 UTC is still Sunday in Sweden; 23:30 UTC is Monday 00:30
    expect(summaryWeek(new Date('2027-01-03T22:59:00Z'))).toMatchObject({
      from: '2026-12-21',
      to: '2026-12-27',
    });
    expect(summaryWeek(new Date('2027-01-03T23:30:00Z'))).toMatchObject({
      from: '2026-12-28',
      to: '2027-01-03',
    });
    expect(summaryWeek(new Date('2027-01-06T12:00:00Z'))).toMatchObject({
      from: '2026-12-28',
      to: '2027-01-03',
    });
  });
});

describe('summaryWeek across a clock change', () => {
  it('runs from Swedish midnight to Swedish midnight (167 hours in March)', () => {
    // Summer time starts Sunday 28 March 2027; the run is Monday 29 March 07:00 (05:00 UTC)
    const week = summaryWeek(new Date('2027-03-29T05:00:00Z'));
    expect(week).toMatchObject({ from: '2027-03-22', to: '2027-03-28' });
    expect(week.start.toISOString()).toBe('2027-03-21T23:00:00.000Z');
    expect(week.end.toISOString()).toBe('2027-03-28T22:00:00.000Z');
  });
});

describe('hadVisitors', () => {
  const none = {
    conversations: 0,
    answered: 0,
    notAnswered: 0,
    leads: 0,
    booked: 0,
  };
  it('needs a website conversation or a lead', () => {
    expect(hadVisitors(none)).toBe(false);
    expect(hadVisitors({ ...none, conversations: 1 })).toBe(true);
    expect(hadVisitors({ ...none, leads: 1 })).toBe(true);
  });
});

describe('ChatWeeklySummary.sendAll', () => {
  const prisma = {
    tenant: { findMany: jest.fn() },
    chatConversation: { count: jest.fn() },
    chatMessage: { count: jest.fn() },
    chatLead: { count: jest.fn() },
    chatUsage: { aggregate: jest.fn() },
    messagePack: { aggregate: jest.fn() },
    businessProfile: { findUnique: jest.fn() },
    user: { findMany: jest.fn() },
  };
  const outbox = { queue: jest.fn() };
  const summary = new ChatWeeklySummary(
    prisma as unknown as PrismaService,
    outbox as unknown as EmailOutbox,
  );
  const monday = new Date('2026-12-28T06:00:00Z');

  afterAll(() => summary.onModuleDestroy());

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.tenant.findMany.mockResolvedValue([
      { id: 't1', name: 'fix-ab', chatMessages: 1000 },
    ]);
    prisma.chatConversation.count.mockResolvedValue(12);
    prisma.chatMessage.count
      .mockResolvedValueOnce(30) // answered
      .mockResolvedValueOnce(2); // not answered
    prisma.chatLead.count
      .mockResolvedValueOnce(3) // leads
      .mockResolvedValueOnce(1); // booked
    prisma.chatUsage.aggregate.mockResolvedValue({ _sum: { messages: 240 } });
    prisma.messagePack.aggregate.mockResolvedValue({ _sum: { messages: 0 } });
    prisma.businessProfile.findUnique.mockResolvedValue({ name: 'Fix' });
    prisma.user.findMany.mockResolvedValue([
      { id: 'u1', email: 'a@example.test' },
      { id: 'u2', email: 'b@example.test' },
    ]);
  });

  it('asks only shops with the chat answering and the summary on', async () => {
    await summary.sendAll(monday);
    expect(prisma.tenant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          chatContactOnly: false,
          features: { has: 'chat' },
          chatSettings: { weeklySummary: true },
        },
      }),
    );
  });

  it('counts the website’s week, never Try it, within the shop', async () => {
    await summary.sendAll(monday);
    const week = {
      gte: new Date('2026-12-20T23:00:00Z'),
      lt: new Date('2026-12-27T23:00:00Z'),
    };
    expect(prisma.chatConversation.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', channel: 'widget', createdAt: week },
    });
    expect(prisma.chatMessage.count).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        role: 'assistant',
        createdAt: week,
        conversation: { channel: 'widget' },
      },
    });
    expect(prisma.chatLead.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', bookedAt: week },
    });
  });

  it('emails each admin the counts once per week, keyed by the user, not the address', async () => {
    await summary.sendAll(monday);
    expect(outbox.queue).toHaveBeenCalledTimes(2);
    expect(outbox.queue).toHaveBeenCalledWith({
      tenantId: 't1',
      kind: 'chat_weekly_summary',
      to: 'a@example.test',
      data: {
        shopName: 'Fix',
        from: '2026-12-21',
        to: '2026-12-27',
        conversations: 12,
        answered: 30,
        notAnswered: 2,
        leads: 3,
        booked: 1,
        month: '2026-12',
        messages: 240,
        allowance: 1000,
      },
      ref: { resourceType: 'chat_week', resourceId: '2026-12-21' },
      onceKey: 'chat_weekly_summary:2026-12-21:u1',
    });
  });

  it('sends nothing for a week without visitors', async () => {
    prisma.chatConversation.count.mockResolvedValue(0);
    prisma.chatLead.count.mockReset().mockResolvedValue(0);
    await summary.sendAll(monday);
    expect(outbox.queue).not.toHaveBeenCalled();
  });

  it('goes on with the next shop when one fails', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      { id: 'bad', name: 'bad', chatMessages: 0 },
      { id: 't1', name: 'fix-ab', chatMessages: 1000 },
    ]);
    prisma.chatConversation.count
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue(12);
    await expect(summary.sendAll(monday)).resolves.toBeUndefined();
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 't1' }),
    );
  });
});
