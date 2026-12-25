import type { PrismaService } from '@app/shared';
import { ChatConversationService } from './chat-conversation.service';

describe('ChatConversationService', () => {
  const prisma = {
    chatConversation: {
      findMany: jest.fn<Promise<unknown>, [{ where: unknown }]>(),
      count: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn<Promise<{ count: number }>, [unknown]>(),
    },
    chatMessage: { findMany: jest.fn() },
    $transaction: jest.fn((queries: Array<Promise<unknown>>) =>
      Promise.all(queries),
    ),
    $queryRaw: jest.fn<
      Promise<unknown>,
      [TemplateStringsArray, ...unknown[]]
    >(),
  };
  const service = new ChatConversationService(
    prisma as unknown as PrismaService,
  );
  const at = new Date('2026-12-25T10:00:00.000Z');
  const row = {
    id: 'c1',
    messageCount: 2,
    handedOff: true,
    handOffReason: 'not_in_facts',
    createdAt: at,
    lastMessageAt: at,
    messages: [{ text: 'Lagar ni tvättmaskiner?' }],
    leads: [{ id: 'l1', name: 'Ada', status: 'new' }],
    _count: { messages: 1 },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatConversation.findMany.mockResolvedValue([row]);
    prisma.chatConversation.count.mockResolvedValue(41);
  });

  it('lists the website conversations of the shop only, newest message first, a page at a time', async () => {
    const page = await service.list('t1', { page: 2, limit: 20 });
    const args = prisma.chatConversation.findMany.mock.calls[0][0];
    expect(args).toMatchObject({
      where: { tenantId: 't1', channel: 'widget' },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
      skip: 20,
      take: 20,
    });
    expect(prisma.chatConversation.count).toHaveBeenCalledWith({
      where: args.where,
    });
    expect(page.meta).toMatchObject({ total: 41, page: 2 });
    expect(page.data[0]).toEqual({
      id: 'c1',
      messageCount: 2,
      handedOff: true,
      handOffReason: 'not_in_facts',
      createdAt: at.toISOString(),
      lastMessageAt: at.toISOString(),
      firstMessage: 'Lagar ni tvättmaskiner?',
      notAnsweredCount: 1,
      lead: { id: 'l1', name: 'Ada', status: 'new' },
    });
  });

  it('searches message text and the contact form, any case, within the shop', async () => {
    await service.list('t1', { page: 1, limit: 20, search: 'ada@example' });
    const contains = { contains: 'ada@example', mode: 'insensitive' };
    expect(prisma.chatConversation.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      channel: 'widget',
      OR: [
        { messages: { some: { text: contains } } },
        {
          leads: {
            some: {
              OR: [
                { name: contains },
                { email: contains },
                { phone: contains },
              ],
            },
          },
        },
      ],
    });
  });

  it('deletes only the shop’s website conversation; its messages and lead go by cascade', async () => {
    prisma.chatConversation.deleteMany.mockResolvedValueOnce({ count: 1 });
    await expect(service.delete('t1', 'c1', 'u1')).resolves.toEqual({
      success: true,
    });
    expect(prisma.chatConversation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'c1', tenantId: 't1', channel: 'widget' },
    });
  });

  it('refuses to delete another shop’s or a Try it conversation (404)', async () => {
    prisma.chatConversation.deleteMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.delete('t1', 'c9', 'u1')).rejects.toThrow(
      'Conversation not found',
    );
  });

  it('filters not answered and handed off in the query', async () => {
    await service.list('t1', { page: 1, limit: 20, filter: 'not_answered' });
    await service.list('t1', { page: 1, limit: 20, filter: 'handed_off' });
    const [first, second] = prisma.chatConversation.findMany.mock.calls.map(
      (call) => call[0].where,
    );
    expect(first).toEqual({
      tenantId: 't1',
      channel: 'widget',
      messages: { some: { notAnswered: true } },
    });
    expect(second).toEqual({
      tenantId: 't1',
      channel: 'widget',
      handedOff: true,
    });
  });

  it('a conversation without messages or a lead', async () => {
    prisma.chatConversation.findMany.mockResolvedValue([
      { ...row, messages: [], leads: [], _count: { messages: 0 } },
    ]);
    const page = await service.list('t1', { page: 1, limit: 20 });
    expect(page.data[0]).toMatchObject({
      firstMessage: null,
      lead: null,
      notAnsweredCount: 0,
    });
  });

  it('reads one conversation of the shop with its messages', async () => {
    prisma.chatConversation.findFirst.mockResolvedValue(row);
    prisma.chatMessage.findMany.mockResolvedValue([
      {
        id: 'm1',
        role: 'user',
        text: 'Hej',
        notAnswered: false,
        createdAt: at,
      },
    ]);
    const conversation = await service.findOne('t1', 'c1');
    expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c1', tenantId: 't1', channel: 'widget' },
      }),
    );
    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', conversationId: 'c1' },
      }),
    );
    expect(conversation.messages).toEqual([
      {
        id: 'm1',
        role: 'user',
        text: 'Hej',
        notAnswered: false,
        createdAt: at.toISOString(),
      },
    ]);
  });

  it('404 for a conversation that is not the shop’s', async () => {
    prisma.chatConversation.findFirst.mockResolvedValue(null);
    await expect(service.findOne('t2', 'c1')).rejects.toMatchObject({
      status: 404,
    });
    expect(prisma.chatMessage.findMany).not.toHaveBeenCalled();
  });

  it('unanswered questions: the shop’s, grouped, with where they were asked', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { text: 'Tar ni Swish?', askedAt: at, conversationId: 'c1' },
      { text: 'tar ni swish', askedAt: at, conversationId: 'c2' },
    ]);
    const result = await service.unanswered('t1');
    const [strings, ...values] = prisma.$queryRaw.mock.calls[0];
    expect(strings.join('?')).toContain(`c.channel = 'widget'`);
    expect(values.slice(0, 3)).toEqual(['t1', 't1', 't1']);
    expect(result).toEqual({
      questions: 2,
      groups: [
        {
          count: 2,
          lastAskedAt: at.toISOString(),
          questions: [
            {
              text: 'Tar ni Swish?',
              askedAt: at.toISOString(),
              conversationId: 'c1',
            },
            {
              text: 'tar ni swish',
              askedAt: at.toISOString(),
              conversationId: 'c2',
            },
          ],
        },
      ],
    });
  });
});
