import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import { DemoShopsService } from './demo-shops.service';

describe('DemoShopsService', () => {
  const prisma = { tenant: { findMany: jest.fn(), deleteMany: jest.fn() } };
  const service = new DemoShopsService(prisma as unknown as PrismaService);
  const now = new Date('2027-01-30T10:00:00Z');

  beforeEach(() => jest.resetAllMocks());

  it('deletes only a demo', async () => {
    prisma.tenant.deleteMany.mockResolvedValue({ count: 1 });
    await expect(service.delete('t9')).resolves.toEqual({ success: true });
    expect(prisma.tenant.deleteMany).toHaveBeenCalledWith({
      where: { id: 't9', demoUntil: { not: null } },
    });
    prisma.tenant.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.delete('t1')).rejects.toThrow(NotFoundException);
  });

  it('deletes expired demos without an open hand-over, repeating the condition', async () => {
    const where = {
      demoUntil: { lte: now },
      teamInvites: { none: { expiresAt: { gt: now } } },
    };
    prisma.tenant.findMany.mockResolvedValue([{ id: 't8' }, { id: 't9' }]);
    // t9 was handed over meanwhile
    prisma.tenant.deleteMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    await expect(service.deleteExpired(now)).resolves.toBe(1);
    expect(prisma.tenant.findMany).toHaveBeenCalledWith({
      where,
      select: { id: true },
    });
    expect(prisma.tenant.deleteMany).toHaveBeenCalledWith({
      where: { id: 't8', ...where },
    });
  });
});
