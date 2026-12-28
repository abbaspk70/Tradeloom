import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { MyDataResponseSchema } from '@app/shared';
import type { PrismaService } from '@app/shared';
import { MyAccountService } from './my-account.service';

describe('MyAccountService', () => {
  const prisma = { user: { findFirst: jest.fn(), deleteMany: jest.fn() } };
  const service = new MyAccountService(prisma as unknown as PrismaService);

  beforeEach(() => jest.resetAllMocks());

  describe('exportData', () => {
    it('is scoped to the person and shop, and fits the response contract', async () => {
      prisma.user.findFirst.mockResolvedValue({
        email: 'sara@example.test',
        firstName: 'Sara',
        lastName: 'B',
        role: 'USER',
        isOwner: false,
        isActive: true,
        createdAt: new Date('2026-12-01T10:00:00Z'),
        lastLoginAt: null,
        emailVerifiedAt: new Date('2026-12-01T10:05:00Z'),
        tenant: { name: 'Shop', slug: 'shop' },
        refreshTokens: [
          {
            createdAt: new Date('2026-12-27T08:00:00Z'),
            expiresAt: new Date('2027-01-03T08:00:00Z'),
          },
        ],
        apiTokens: [
          {
            name: 'Claude',
            prefix: 'tl_pat_ab',
            scopes: ['content:read'],
            createdAt: new Date('2026-12-02T00:00:00Z'),
            lastUsedAt: null,
            expiresAt: new Date('2027-03-01T00:00:00Z'),
            revokedAt: null,
            oauthClient: { clientName: 'Claude' },
          },
        ],
      });

      const data = await service.exportData('t1', 'u1');

      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'u1', tenantId: 't1' } }),
      );
      expect(MyDataResponseSchema.parse(data)).toEqual(data);
      expect(data.account).toMatchObject({
        email: 'sara@example.test',
        role: 'user',
        lastLoginAt: null,
      });
      expect(data.apiTokens[0]).toMatchObject({
        connectedApp: 'Claude',
        prefix: 'tl_pat_ab',
      });
      // Never a hash
      const [{ select }] = prisma.user.findFirst.mock.calls[0] as [
        {
          select: {
            password?: unknown;
            apiTokens: { select: { tokenHash?: unknown } };
            refreshTokens: { select: { token?: unknown } };
          };
        },
      ];
      expect(select.password).toBeUndefined();
      expect(select.apiTokens.select.tokenHash).toBeUndefined();
      expect(select.refreshTokens.select.token).toBeUndefined();
    });

    it('is a 404 for a user not in the shop', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.exportData('t1', 'u1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('deleteAccount', () => {
    const member = async (overrides: Record<string, unknown> = {}) => ({
      id: 'u1',
      password: await bcrypt.hash('right-password', 4),
      isOwner: false,
      role: 'USER',
      ...overrides,
    });

    it('deletes a member who gives the right password, scoped by shop', async () => {
      prisma.user.findFirst.mockResolvedValue(await member());
      await expect(
        service.deleteAccount('t1', 'u1', { password: 'right-password' }),
      ).resolves.toEqual({ success: true });
      expect(prisma.user.deleteMany).toHaveBeenCalledWith({
        where: { id: 'u1', tenantId: 't1' },
      });
    });

    it('refuses a wrong password with a 400 and deletes nothing', async () => {
      prisma.user.findFirst.mockResolvedValue(await member());
      await expect(
        service.deleteAccount('t1', 'u1', { password: 'wrong' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.deleteMany).not.toHaveBeenCalled();
    });

    it('refuses the owner (the account goes with the shop) and the platform owner', async () => {
      prisma.user.findFirst.mockResolvedValue(
        await member({ isOwner: true, role: 'TENANT_ADMIN' }),
      );
      await expect(
        service.deleteAccount('t1', 'u1', { password: 'right-password' }),
      ).rejects.toThrow(/goes with the shop/);
      prisma.user.findFirst.mockResolvedValue(
        await member({ role: 'SUPER_ADMIN' }),
      );
      await expect(
        service.deleteAccount('t1', 'u1', { password: 'right-password' }),
      ).rejects.toThrow(/platform owner/);
      expect(prisma.user.deleteMany).not.toHaveBeenCalled();
    });
  });
});
