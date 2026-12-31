import type { PrismaService } from '@app/shared';
import { OwnerShopsService } from './owner-shops.service';

const NOW = new Date('2026-12-26T12:00:00Z');

const PLAN_NAMES: Record<string, string> = {
  chat: 'Chat',
  tradeloom: 'Tradeloom',
};
const shop = (
  id: string,
  features: string[],
  users = 2,
  planKey: string | null = null,
  chatMessages = 1000,
) => ({
  id,
  name: `Shop ${id}`,
  slug: `shop-${id}`,
  domain: null,
  isActive: true,
  approval: 'approved',
  features,
  chatMessages,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  subscription: planKey
    ? {
        planKey,
        state: 'free',
        plan: { name: PLAN_NAMES[planKey] },
        dealMessages: null,
        dealFeatures: [],
        dealNote: null,
        tenant: { ownPlanPrices: [] },
      }
    : null,
  users: [{ firstName: 'Sara', lastName: 'Berg', email: `${id}@example.test` }],
  _count: { users },
});

describe('OwnerShopsService', () => {
  const prisma = {
    tenant: { findMany: jest.fn(), count: jest.fn() },
    user: { groupBy: jest.fn() },
    chatUsage: { groupBy: jest.fn() },
    messagePack: { groupBy: jest.fn() },
    $transaction: jest.fn((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
  };
  const service = new OwnerShopsService(prisma as unknown as PrismaService);
  const query = { page: 1, limit: 50 };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.tenant.findMany.mockResolvedValue([
      shop(
        't1',
        ['chat', 'catalog', 'store_sync', 'trade_in'],
        2,
        'tradeloom',
        5000,
      ),
      shop('t2', ['chat'], 2, 'chat', 1000),
      shop('t3', ['catalog'], 1),
    ]);
    prisma.tenant.count.mockResolvedValue(3);
    prisma.user.groupBy.mockResolvedValue([
      {
        tenantId: 't1',
        _max: { lastLoginAt: new Date('2026-12-25T08:00:00Z') },
      },
      { tenantId: 't2', _max: { lastLoginAt: null } },
    ]);
    prisma.chatUsage.groupBy.mockResolvedValue([
      { tenantId: 't1', _sum: { messages: 412 } },
      { tenantId: 't2', _sum: { messages: null } },
    ]);
    // t2 bought a pack this month
    prisma.messagePack.groupBy.mockResolvedValue([
      { tenantId: 't2', _sum: { messages: 1000 } },
    ]);
  });

  it('lists every shop with its plan, state, people, last sign-in and chat messages against its allowance', async () => {
    const page = await service.list(query, NOW);
    expect(page.meta.total).toBe(3);
    expect(page.data[0]).toEqual({
      id: 't1',
      name: 'Shop t1',
      slug: 'shop-t1',
      domain: null,
      isActive: true,
      approval: 'approved',
      features: ['chat', 'catalog', 'store_sync', 'trade_in'],
      createdAt: '2026-12-01T10:00:00.000Z',
      plan: { key: 'tradeloom', name: 'Tradeloom', state: 'free', deal: null },
      owner: { firstName: 'Sara', lastName: 'Berg', email: 't1@example.test' },
      people: 2,
      lastActiveAt: '2026-12-25T08:00:00.000Z',
      chatMessages: 412,
      chatAllowance: 5000,
    });
    expect(page.data[1]).toMatchObject({
      plan: { key: 'chat', name: 'Chat', state: 'free' },
      chatAllowance: 2000,
      lastActiveAt: null,
      chatMessages: 0,
    });
    // Without the chat there is no allowance; before its subscription is made, no plan
    expect(page.data[2]).toMatchObject({
      plan: null,
      chatMessages: 0,
      chatAllowance: null,
    });
  });

  it("reads this month's usage (UTC) and sign-ins of the page's shops only", async () => {
    await service.list(query, NOW);
    expect(prisma.chatUsage.groupBy).toHaveBeenCalledWith({
      by: ['tenantId'],
      where: { tenantId: { in: ['t1', 't2', 't3'] }, month: '2026-12' },
      _sum: { messages: true },
    });
    expect(prisma.user.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: { in: ['t1', 't2', 't3'] } },
      }),
    );
  });

  it('filters by the subscription state', async () => {
    await service.list({ ...query, state: 'ended' }, NOW);
    expect(prisma.tenant.count).toHaveBeenCalledWith({
      where: { demoUntil: null, subscription: { state: 'ended' } },
    });
  });

  it('searches name, address, domain and people’s emails, and filters by approval', async () => {
    await service.list({ ...query, search: 'fix', approval: 'pending' }, NOW);
    const contains = { contains: 'fix', mode: 'insensitive' };
    expect(prisma.tenant.count).toHaveBeenCalledWith({
      where: {
        demoUntil: null,
        approval: 'pending',
        OR: [
          { name: contains },
          { slug: contains },
          { domain: contains },
          { users: { some: { email: contains } } },
        ],
      },
    });
  });

  it('asks nothing more for an empty page', async () => {
    prisma.tenant.findMany.mockResolvedValue([]);
    prisma.tenant.count.mockResolvedValue(0);
    const page = await service.list({ page: 2, limit: 50 }, NOW);
    expect(page.data).toEqual([]);
    expect(prisma.chatUsage.groupBy).not.toHaveBeenCalled();
    expect(prisma.user.groupBy).not.toHaveBeenCalled();
  });
});
