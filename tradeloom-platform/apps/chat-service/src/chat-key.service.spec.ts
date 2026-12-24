import type { PrismaService } from '@app/shared';
import { CHAT_KEY_PREFIX } from '@app/shared';
import { ChatKeyService, newChatKey } from './chat-key.service';

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'k1',
  tenantId: 't1',
  key: 'tl_chat_abc',
  revokedAt: null as Date | null,
  createdAt: new Date('2026-12-24T10:00:00Z'),
  ...overrides,
});

describe('ChatKeyService', () => {
  const prisma = {
    chatKey: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const service = new ChatKeyService(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it('makes unguessable keys with the public prefix', () => {
    const a = newChatKey();
    const b = newChatKey();
    expect(a.startsWith(CHAT_KEY_PREFIX)).toBe(true);
    expect(a.length).toBeGreaterThanOrEqual(CHAT_KEY_PREFIX.length + 24);
    expect(a).not.toBe(b);
  });

  it('lists the shop’s keys only, newest first, without the tenant', async () => {
    prisma.chatKey.findMany.mockResolvedValue([row()]);
    const keys = await service.list('t1');
    expect(prisma.chatKey.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    expect(keys).toEqual([
      {
        id: 'k1',
        key: 'tl_chat_abc',
        revokedAt: null,
        createdAt: '2026-12-24T10:00:00.000Z',
      },
    ]);
  });

  it('creates a key for the shop while fewer than three work', async () => {
    prisma.chatKey.count.mockResolvedValue(2);
    prisma.chatKey.create.mockImplementation(
      ({ data }: { data: { tenantId: string; key: string } }) =>
        Promise.resolve(row(data)),
    );
    const key = await service.create('t1');
    expect(prisma.chatKey.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', revokedAt: null },
    });
    expect(key.key.startsWith(CHAT_KEY_PREFIX)).toBe(true);
  });

  it('refuses a fourth working key (409)', async () => {
    prisma.chatKey.count.mockResolvedValue(3);
    await expect(service.create('t1')).rejects.toMatchObject({ status: 409 });
    expect(prisma.chatKey.create).not.toHaveBeenCalled();
  });

  it('revokes only the shop’s own key, and 404 for another shop’s', async () => {
    prisma.chatKey.updateMany.mockResolvedValue({ count: 1 });
    prisma.chatKey.findFirst.mockResolvedValue(
      row({ revokedAt: new Date('2026-12-24T11:00:00Z') }),
    );
    const revoked = await service.revoke('t1', 'k1');
    expect(prisma.chatKey.updateMany).toHaveBeenCalledWith({
      where: { id: 'k1', tenantId: 't1', revokedAt: null },
      data: { revokedAt: expect.any(Date) as unknown },
    });
    expect(revoked.revokedAt).toBe('2026-12-24T11:00:00.000Z');

    prisma.chatKey.updateMany.mockResolvedValue({ count: 0 });
    prisma.chatKey.findFirst.mockResolvedValue(null);
    await expect(service.revoke('t1', 'other')).rejects.toMatchObject({
      status: 404,
    });
  });
});
