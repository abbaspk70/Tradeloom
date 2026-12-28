import type { PrismaService } from '@app/shared';
import { ShopRetentionService } from './shop-retention.service';

describe('ShopRetentionService', () => {
  const prisma = {
    retentionSettings: { findUniqueOrThrow: jest.fn(), update: jest.fn() },
    tenant: { findMany: jest.fn(), deleteMany: jest.fn() },
  };
  const service = new ShopRetentionService(prisma as unknown as PrismaService);
  const now = new Date('2026-12-28T12:00:00.000Z');
  const settings = (over: Record<string, unknown> = {}) => ({
    rejectedSignupDays: 30,
    endedShopMonths: 12,
    tradeInClosedMonths: 3,
    tradeInOpenMonths: null,
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...over,
  });
  const rejected = {
    id: 'r1',
    name: 'Rejected shop',
    reviewedAt: new Date('2026-11-20T12:00:00.000Z'),
  };
  const ended = {
    id: 'e1',
    name: 'Ended shop',
    subscription: { endedAt: new Date('2025-12-01T09:00:00.000Z') },
  };
  const notTheOperators = { users: { none: { role: 'SUPER_ADMIN' } } };

  beforeEach(() => jest.resetAllMocks());

  /** findMany answers the rejected query first, then the ended one */
  const found = (rejectedRows: unknown[], endedRows: unknown[]) =>
    prisma.tenant.findMany.mockImplementation(
      ({ where }: { where: { approval?: string } }) =>
        Promise.resolve(
          where.approval === 'rejected' ? rejectedRows : endedRows,
        ),
    );

  it('deletes rejected signups and ended shops past their periods, never the operator’s', async () => {
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue(settings());
    found([rejected], [ended]);
    prisma.tenant.deleteMany.mockResolvedValue({ count: 1 });

    await expect(service.deleteDue(now)).resolves.toBe(2);

    expect(prisma.tenant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          approval: 'rejected',
          reviewedAt: { lte: new Date('2026-11-28T12:00:00.000Z') },
          ...notTheOperators,
        },
      }),
    );
    expect(prisma.tenant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          subscription: {
            state: 'ended',
            endedAt: { lte: new Date('2025-12-28T12:00:00.000Z') },
          },
          ...notTheOperators,
        },
      }),
    );
    // Each delete repeats its condition: a shop approved or paying again meanwhile stays
    expect(prisma.tenant.deleteMany).toHaveBeenCalledWith({
      where: {
        id: 'r1',
        approval: 'rejected',
        reviewedAt: { lte: new Date('2026-11-28T12:00:00.000Z') },
        ...notTheOperators,
      },
    });
    expect(prisma.tenant.deleteMany).toHaveBeenCalledWith({
      where: {
        id: 'e1',
        subscription: {
          state: 'ended',
          endedAt: { lte: new Date('2025-12-28T12:00:00.000Z') },
        },
        ...notTheOperators,
      },
    });
  });

  it('deletes nothing while a saved change is younger than a day', async () => {
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue(
      settings({ updatedAt: new Date('2026-12-28T00:00:00.000Z') }),
    );
    await expect(service.deleteDue(now)).resolves.toBe(0);
    expect(prisma.tenant.findMany).not.toHaveBeenCalled();
    expect(prisma.tenant.deleteMany).not.toHaveBeenCalled();
  });

  it('looks for nothing when the periods are empty (never)', async () => {
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue(
      settings({ rejectedSignupDays: null, endedShopMonths: null }),
    );
    await expect(service.deleteDue(now)).resolves.toBe(0);
    expect(prisma.tenant.findMany).not.toHaveBeenCalled();
  });

  it('counts a shop gone meanwhile as not deleted and goes on after a failure', async () => {
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue(settings());
    found([rejected, { ...rejected, id: 'r2' }], [ended]);
    prisma.tenant.deleteMany
      .mockRejectedValueOnce(new Error('database away'))
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 1 });
    await expect(service.deleteDue(now)).resolves.toBe(1);
    expect(prisma.tenant.deleteMany).toHaveBeenCalledTimes(3);
  });

  it('lists the coming deletions soonest first, none before a new change counts', async () => {
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue(
      settings({ updatedAt: new Date('2026-12-28T06:00:00.000Z') }),
    );
    found([rejected], [ended]);

    const result = await service.get(now);

    expect(result.takesEffectAt).toBe('2026-12-29T06:00:00.000Z');
    expect(result.upcomingTotal).toBe(2);
    // Both were due already (the ended one first); they go once the change counts
    expect(result.upcoming).toEqual([
      {
        tenantId: 'e1',
        name: 'Ended shop',
        reason: 'ended_shop',
        deletesAt: '2026-12-29T06:00:00.000Z',
      },
      {
        tenantId: 'r1',
        name: 'Rejected shop',
        reason: 'rejected_signup',
        deletesAt: '2026-12-29T06:00:00.000Z',
      },
    ]);
  });

  it('gives each shop its own date once the settings count', async () => {
    prisma.retentionSettings.findUniqueOrThrow.mockResolvedValue(settings());
    found(
      [{ ...rejected, reviewedAt: new Date('2026-12-20T08:00:00.000Z') }],
      [],
    );
    const result = await service.get(now);
    expect(result.takesEffectAt).toBeNull();
    expect(result.upcoming).toEqual([
      expect.objectContaining({
        tenantId: 'r1',
        deletesAt: '2027-01-19T08:00:00.000Z',
      }),
    ]);
  });
});
