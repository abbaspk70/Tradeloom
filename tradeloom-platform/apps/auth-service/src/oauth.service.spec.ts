import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import { OAuthService, s256 } from './oauth.service';
import { hashToken } from './token-hash';

const client = {
  id: 'c1',
  clientName: 'Claude',
  redirectUris: [
    'https://claude.ai/api/mcp/auth_callback',
    'http://localhost/callback',
  ],
  createdAt: new Date('2026-12-08T10:00:00Z'),
};
const VERIFIER = 'v'.repeat(50);

const authorizeDto = {
  clientId: 'c1',
  redirectUri: 'https://claude.ai/api/mcp/auth_callback',
  codeChallenge: s256(VERIFIER),
  state: 'st',
  resource: 'https://app.example/mcp',
  scopes: ['content:read' as const, 'pages:draft' as const],
  approved: true,
};

describe('OAuthService', () => {
  const prisma = {
    oAuthClient: { create: jest.fn(), findUnique: jest.fn() },
    oAuthAuthorizationCode: {
      create: jest.fn(),
      deleteMany: jest.fn(),
      findUnique: jest.fn(),
    },
    apiToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    user: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new OAuthService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((ops: Promise<unknown>[]) =>
      Promise.all(ops),
    );
    prisma.oAuthClient.findUnique.mockResolvedValue(client);
    prisma.apiToken.create.mockResolvedValue({ id: 'tok1' });
  });

  describe('authorize', () => {
    it('stores only the hash of the code it sends back with the state', async () => {
      const { redirectUrl } = await service.authorize('t1', 'u1', authorizeDto);
      const url = new URL(redirectUrl);
      expect(url.origin + url.pathname).toBe(
        'https://claude.ai/api/mcp/auth_callback',
      );
      expect(url.searchParams.get('state')).toBe('st');
      const code = url.searchParams.get('code')!;
      const [{ data }] = prisma.oAuthAuthorizationCode.create.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(data).toMatchObject({
        codeHash: hashToken(code),
        clientId: 'c1',
        tenantId: 't1',
        userId: 'u1',
        scopes: ['content:read', 'pages:draft'],
      });
      expect(JSON.stringify(data)).not.toContain(code);
    });

    it('sends nothing to an address the client did not register', async () => {
      await expect(
        service.authorize('t1', 'u1', {
          ...authorizeDto,
          redirectUri: 'https://evil.example/cb',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.authorize('t1', 'u1', {
          ...authorizeDto,
          approved: false,
          redirectUri: 'https://evil.example/cb',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.oAuthAuthorizationCode.create).not.toHaveBeenCalled();
    });

    it('allows any port on a registered loopback address', async () => {
      const { redirectUrl } = await service.authorize('t1', 'u1', {
        ...authorizeDto,
        redirectUri: 'http://localhost:51234/callback',
      });
      expect(redirectUrl.startsWith('http://localhost:51234/callback?')).toBe(
        true,
      );
    });

    it('answers a denial with access_denied and no code', async () => {
      const { redirectUrl } = await service.authorize('t1', 'u1', {
        ...authorizeDto,
        approved: false,
      });
      const url = new URL(redirectUrl);
      expect(url.searchParams.get('error')).toBe('access_denied');
      expect(url.searchParams.get('code')).toBeNull();
      expect(prisma.oAuthAuthorizationCode.create).not.toHaveBeenCalled();
    });

    it('refuses an unknown client', async () => {
      prisma.oAuthClient.findUnique.mockResolvedValue(null);
      await expect(service.authorize('t1', 'u1', authorizeDto)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('token: authorization code', () => {
    const stored = {
      id: 'code1',
      clientId: 'c1',
      tenantId: 't1',
      userId: 'u1',
      redirectUri: authorizeDto.redirectUri,
      codeChallenge: s256(VERIFIER),
      scopes: ['content:read', 'pages:draft'],
      resource: 'https://app.example/mcp',
      expiresAt: new Date(Date.now() + 60_000),
      client: { clientName: 'Claude' },
    };
    const exchange = (overrides: object = {}) =>
      service.token({
        grantType: 'authorization_code',
        clientId: 'c1',
        code: 'the-code',
        codeVerifier: VERIFIER,
        redirectUri: authorizeDto.redirectUri,
        resource: 'https://app.example/mcp',
        ...overrides,
      });

    beforeEach(() => {
      prisma.oAuthAuthorizationCode.findUnique.mockResolvedValue(stored);
      prisma.oAuthAuthorizationCode.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.findFirst.mockResolvedValue({
        id: 'u1',
        tenant: { isActive: true, approval: 'approved' },
      });
    });

    it('makes the connection: an API token row with a refresh token, hashes only', async () => {
      const tokens = await exchange();
      expect(tokens.token_type).toBe('Bearer');
      expect(tokens.expires_in).toBe(3600);
      expect(tokens.scope).toBe('content:read pages:draft');
      expect(tokens.access_token.startsWith('tl_pat_')).toBe(true);
      const [{ data }] = prisma.apiToken.create.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(data).toMatchObject({
        tenantId: 't1',
        userId: 'u1',
        oauthClientId: 'c1',
        name: 'Claude: Claude',
        tokenHash: hashToken(tokens.access_token),
        refreshTokenHash: hashToken(tokens.refresh_token),
      });
      expect(prisma.oAuthAuthorizationCode.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { codeHash: hashToken('the-code') },
        }),
      );
    });

    it('refuses a wrong PKCE verifier, address, resource or client', async () => {
      for (const overrides of [
        { codeVerifier: 'w'.repeat(50) },
        { redirectUri: 'https://claude.ai/other' },
        { resource: 'https://other.example/mcp' },
        { clientId: 'c2' },
      ]) {
        await expect(exchange(overrides)).rejects.toThrow(/invalid_grant/);
      }
      expect(prisma.apiToken.create).not.toHaveBeenCalled();
    });

    it('gives tokens to one of two requests with the same code', async () => {
      prisma.oAuthAuthorizationCode.deleteMany.mockResolvedValue({ count: 0 });
      await expect(exchange()).rejects.toThrow(/unknown or used code/);
      expect(prisma.apiToken.create).not.toHaveBeenCalled();
    });

    it('refuses an expired code or a person no longer active', async () => {
      prisma.oAuthAuthorizationCode.findUnique.mockResolvedValue({
        ...stored,
        expiresAt: new Date(Date.now() - 1),
      });
      await expect(exchange()).rejects.toThrow(/expired code/);
      prisma.oAuthAuthorizationCode.findUnique.mockResolvedValue(stored);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(exchange()).rejects.toThrow(/no longer active/);
      // A shop waiting for approval gets no connection
      prisma.user.findFirst.mockResolvedValue({
        id: 'u1',
        tenant: { isActive: true, approval: 'pending' },
      });
      await expect(exchange()).rejects.toThrow(/no longer active/);
    });
  });

  describe('token: refresh', () => {
    const row = {
      id: 'tok1',
      oauthClientId: 'c1',
      revokedAt: null,
      refreshTokenHash: hashToken('old-refresh'),
      refreshExpiresAt: new Date(Date.now() + 60_000),
      scopes: ['content:read'],
      user: { isActive: true },
      tenant: { isActive: true, approval: 'approved' },
    };
    const refresh = (clientId = 'c1') =>
      service.token({
        grantType: 'refresh_token',
        clientId,
        refreshToken: 'old-refresh',
      });

    it('rotates both tokens, conditional on the old refresh hash', async () => {
      prisma.apiToken.findUnique.mockResolvedValue(row);
      prisma.apiToken.updateMany.mockResolvedValue({ count: 1 });
      const tokens = await refresh();
      const [{ where, data }] = prisma.apiToken.updateMany.mock.calls[0] as [
        { where: object; data: Record<string, unknown> },
      ];
      expect(where).toEqual({
        id: 'tok1',
        refreshTokenHash: hashToken('old-refresh'),
      });
      expect(data.tokenHash).toBe(hashToken(tokens.access_token));
      expect(data.refreshTokenHash).toBe(hashToken(tokens.refresh_token));
      expect(tokens.refresh_token).not.toBe('old-refresh');
    });

    it('refuses another client, a revoked or expired connection, an inactive person', async () => {
      for (const [stored, clientId] of [
        [row, 'c2'],
        [{ ...row, revokedAt: new Date() }, 'c1'],
        [{ ...row, refreshExpiresAt: new Date(Date.now() - 1) }, 'c1'],
        [{ ...row, user: { isActive: false } }, 'c1'],
        [{ ...row, tenant: { isActive: true, approval: 'pending' } }, 'c1'],
        [null, 'c1'],
      ] as const) {
        prisma.apiToken.findUnique.mockResolvedValue(stored);
        await expect(refresh(clientId)).rejects.toThrow(/invalid_grant/);
      }
      expect(prisma.apiToken.updateMany).not.toHaveBeenCalled();
    });

    it('lets one of two renewals with the same token win', async () => {
      prisma.apiToken.findUnique.mockResolvedValue(row);
      prisma.apiToken.updateMany.mockResolvedValue({ count: 0 });
      await expect(refresh()).rejects.toThrow(/invalid_grant/);
    });
  });

  describe('revoke and tokenInfo', () => {
    it('revokes only the client’s own connection, by either token', async () => {
      prisma.apiToken.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.revoke('c1', 'x')).resolves.toEqual({
        success: true,
      });
      expect(prisma.apiToken.updateMany).toHaveBeenCalledWith({
        where: {
          oauthClientId: 'c1',
          revokedAt: null,
          OR: [
            { tokenHash: hashToken('x') },
            { refreshTokenHash: hashToken('x') },
          ],
        },
        data: { revokedAt: expect.any(Date) as unknown },
      });
    });

    it('reads the token within its tenant', async () => {
      prisma.apiToken.findFirst.mockResolvedValue(null);
      await expect(service.tokenInfo('t2', 'tok1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.apiToken.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'tok1', tenantId: 't2' } }),
      );
    });

    it('tells the connector the shop’s plan', async () => {
      const expiresAt = new Date('2027-01-01T00:00:00.000Z');
      prisma.apiToken.findFirst.mockResolvedValue({
        scopes: ['content:read', 'chat:draft'],
        expiresAt,
        oauthClientId: null,
        tenant: { features: ['chat'] },
      });
      await expect(service.tokenInfo('t2', 'tok1')).resolves.toEqual({
        scopes: ['content:read', 'chat:draft'],
        expiresAt: expiresAt.toISOString(),
        clientId: null,
        features: ['chat'],
      });
    });
  });
});
