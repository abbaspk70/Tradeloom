import { NotFoundException, BadRequestException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import { ApiTokenService, MAX_ACTIVE_API_TOKENS } from './api-token.service';
import { hashToken } from './token-hash';

const DAY = 24 * 60 * 60 * 1000;

interface PrismaArgs {
  where?: Record<string, unknown>;
  omit?: Record<string, unknown>;
  data?: Record<string, unknown> & { expiresAt?: Date };
}

/** The Prisma arguments of a mock's first call. */
function firstArgs(mock: jest.Mock): PrismaArgs {
  return (mock.mock.calls[0] as [PrismaArgs])[0];
}

function storedToken(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tok1',
    name: 'Content agent',
    tokenHash: 'hash',
    prefix: 'tl_pat_abcdef',
    scopes: ['content:read'],
    expiresAt: new Date(Date.now() + DAY),
    lastUsedAt: null as Date | null,
    revokedAt: null as Date | null,
    createdAt: new Date(),
    tenantId: 't1',
    userId: 'u1',
    user: { email: 'owner@example.test', role: 'TENANT_ADMIN', isActive: true },
    tenant: { isActive: true, approval: 'approved', features: ['catalog'] },
    ...overrides,
  };
}

describe('ApiTokenService', () => {
  const prisma = {
    apiToken: {
      count: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const service = new ApiTokenService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.apiToken.updateMany.mockResolvedValue({ count: 1 });
  });

  describe('create', () => {
    it('returns the token once and stores only its hash', async () => {
      prisma.apiToken.count.mockResolvedValue(0);
      prisma.apiToken.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'tok1', createdAt: new Date(), ...data }),
      );

      const before = Date.now();
      const { token, apiToken } = await service.create('t1', 'u1', {
        name: 'Content agent',
        scopes: ['content:read', 'pages:draft'],
        expiresInDays: 30,
      });

      expect(token).toMatch(/^tl_pat_[A-Za-z0-9_-]{43}$/);
      const data = firstArgs(prisma.apiToken.create).data ?? {};
      expect(data.tokenHash).toBe(hashToken(token));
      expect(JSON.stringify(data)).not.toContain(token);
      expect(data.prefix).toBe(token.slice(0, 13));
      expect(data).toMatchObject({ tenantId: 't1', userId: 'u1' });
      expect(data.expiresAt?.getTime()).toBeGreaterThanOrEqual(
        before + 30 * DAY,
      );
      expect(apiToken.scopes).toEqual(['content:read', 'pages:draft']);
    });

    it('counts only the tenant’s active tokens and refuses past the limit', async () => {
      prisma.apiToken.count.mockResolvedValue(MAX_ACTIVE_API_TOKENS);

      await expect(
        service.create('t1', 'u1', {
          name: 'x',
          scopes: ['content:read'],
          expiresInDays: 1,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      // Claude connections do not count against the limit
      expect(firstArgs(prisma.apiToken.count).where).toMatchObject({
        tenantId: 't1',
        oauthClientId: null,
        revokedAt: null,
      });
      expect(prisma.apiToken.create).not.toHaveBeenCalled();
    });
  });

  it('lists only the tenant’s tokens, without hashes', async () => {
    prisma.apiToken.findMany.mockResolvedValue([]);
    await service.findAll('t1');
    const args = firstArgs(prisma.apiToken.findMany);
    expect(args.where).toEqual({ tenantId: 't1' });
    expect(args.omit).toEqual({ tokenHash: true, refreshTokenHash: true });
  });

  describe('revoke', () => {
    it('scopes the update by tenant', async () => {
      await expect(service.revoke('t1', 'tok1')).resolves.toEqual({
        success: true,
      });
      expect(firstArgs(prisma.apiToken.updateMany).where).toEqual({
        id: 'tok1',
        tenantId: 't1',
        revokedAt: null,
      });
    });

    it('is a 404 for another tenant’s or a revoked token', async () => {
      prisma.apiToken.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.revoke('t2', 'tok1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('own tokens (everyone, Staff included)', () => {
    it('lists only the caller’s own, in the tenant', async () => {
      prisma.apiToken.findMany.mockResolvedValue([]);
      await service.findOwn('t1', 'u1');
      expect(firstArgs(prisma.apiToken.findMany).where).toEqual({
        tenantId: 't1',
        userId: 'u1',
      });
    });

    it('revokes only the caller’s own: another person’s token is a 404', async () => {
      await service.revokeOwn('t1', 'u1', 'tok1');
      expect(firstArgs(prisma.apiToken.updateMany).where).toEqual({
        id: 'tok1',
        tenantId: 't1',
        userId: 'u1',
        revokedAt: null,
      });
      prisma.apiToken.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.revokeOwn('t1', 'u2', 'tok1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('validate', () => {
    it('resolves a valid token to its user, tenant and scopes', async () => {
      prisma.apiToken.findUnique.mockResolvedValue(storedToken());

      await expect(service.validate('tl_pat_secret')).resolves.toEqual({
        userId: 'u1',
        email: 'owner@example.test',
        tenantId: 't1',
        role: 'tenant_admin',
        apiTokenId: 'tok1',
        apiTokenScopes: ['content:read'],
        features: ['catalog'],
      });
      expect(firstArgs(prisma.apiToken.findUnique).where).toEqual({
        tokenHash: hashToken('tl_pat_secret'),
      });
      expect(prisma.apiToken.updateMany).toHaveBeenCalled();
    });

    it.each([
      ['unknown', null],
      ['revoked', storedToken({ revokedAt: new Date() })],
      ['expired', storedToken({ expiresAt: new Date(Date.now() - 1000) })],
      [
        'of an inactive user',
        storedToken({
          user: { email: 'a@b.c', role: 'USER', isActive: false },
        }),
      ],
      [
        'of an inactive tenant',
        storedToken({ tenant: { isActive: false, approval: 'approved' } }),
      ],
      [
        'of a shop waiting for approval',
        storedToken({ tenant: { isActive: true, approval: 'pending' } }),
      ],
    ])('refuses a token that is %s', async (_label, row) => {
      prisma.apiToken.findUnique.mockResolvedValue(row);
      await expect(service.validate('tl_pat_secret')).resolves.toBeNull();
    });

    it('does not look up a value without the token prefix (a JWT)', async () => {
      await expect(service.validate('eyJhbGciOi.x.y')).resolves.toBeNull();
      expect(prisma.apiToken.findUnique).not.toHaveBeenCalled();
    });

    it('drops scopes it no longer knows', async () => {
      prisma.apiToken.findUnique.mockResolvedValue(
        storedToken({ scopes: ['content:read', 'admin:everything'] }),
      );
      const principal = await service.validate('tl_pat_secret');
      expect(principal?.apiTokenScopes).toEqual(['content:read']);
    });

    it('writes lastUsedAt at most every few minutes', async () => {
      prisma.apiToken.findUnique.mockResolvedValue(
        storedToken({ lastUsedAt: new Date(Date.now() - 60 * 1000) }),
      );
      await service.validate('tl_pat_secret');
      expect(prisma.apiToken.updateMany).not.toHaveBeenCalled();
    });

    it('still accepts the token when lastUsedAt cannot be written', async () => {
      prisma.apiToken.findUnique.mockResolvedValue(storedToken());
      prisma.apiToken.updateMany.mockRejectedValue(new Error('db busy'));
      await expect(service.validate('tl_pat_secret')).resolves.not.toBeNull();
    });
  });
});
