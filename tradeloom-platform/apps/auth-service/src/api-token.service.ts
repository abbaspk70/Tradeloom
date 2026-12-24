import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import {
  API_TOKEN_PREFIX,
  ApiTokenScopeSchema,
  PrismaService,
  UserRole as SharedUserRole,
} from '@app/shared';
import type {
  ApiTokenPrincipal,
  ApiTokenScope,
  CreateApiTokenDto,
} from '@app/shared';
import { tenantAccessRefusal, tenantAccessSelect } from './tenant-access';
import { hashToken } from './token-hash';

/** Active (not revoked, not expired) tokens a tenant may hold at once. */
export const MAX_ACTIVE_API_TOKENS = 20;

/** Characters of the token kept in clear, so the list can show which token is which. */
const VISIBLE_PREFIX_LENGTH = API_TOKEN_PREFIX.length + 6;

/** `lastUsedAt` is written at most this often, so every request does not write a row. */
const LAST_USED_INTERVAL_MS = 5 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

const apiTokenOmit = {
  tokenHash: true,
  refreshTokenHash: true,
} satisfies Prisma.ApiTokenOmit;
type ApiTokenRow = Prisma.ApiTokenGetPayload<{ omit: typeof apiTokenOmit }>;
/** A token as listed (`ApiTokenSchema` on the wire): no hash, known scopes only. */
type ApiTokenView = Omit<ApiTokenRow, 'scopes'> & { scopes: ApiTokenScope[] };

/**
 * Personal access tokens: an API client acts as the token's user, limited to the
 * token's scopes (docs/design/content-agent.md, design 1). Only the SHA-256 hash is
 * stored; the token itself is returned once, on creation.
 */
@Injectable()
export class ApiTokenService {
  private readonly logger = new Logger(ApiTokenService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(
    tenantId: string,
    userId: string,
    dto: CreateApiTokenDto,
  ): Promise<{ token: string; apiToken: ApiTokenView }> {
    const now = new Date();
    // Claude connections (oauthClientId) are not counted: each person's sign-in makes one
    const active = await this.prisma.apiToken.count({
      where: {
        tenantId,
        oauthClientId: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
    });
    if (active >= MAX_ACTIVE_API_TOKENS) {
      throw new BadRequestException(
        `At most ${MAX_ACTIVE_API_TOKENS} active API tokens; revoke one first`,
      );
    }

    const { token, tokenHash, prefix } = newApiToken();
    const created = await this.prisma.apiToken.create({
      data: {
        tenantId,
        userId,
        name: dto.name,
        scopes: dto.scopes,
        expiresAt: new Date(now.getTime() + dto.expiresInDays * DAY_MS),
        tokenHash,
        prefix,
      },
      omit: apiTokenOmit,
    });
    this.logger.log({
      event: 'api_token_created',
      tenantId,
      userId,
      apiTokenId: created.id,
      scopes: dto.scopes,
    });
    return { token, apiToken: toApiToken(created) };
  }

  /** The tenant's tokens and Claude connections (admins) */
  findAll(tenantId: string): Promise<ApiTokenView[]> {
    return this.list({ tenantId });
  }

  /** The caller's own tokens and Claude connections (everyone, Staff included) */
  findOwn(tenantId: string, userId: string): Promise<ApiTokenView[]> {
    return this.list({ tenantId, userId });
  }

  /** Revoking twice, or a token of another tenant, is the same 404. */
  revoke(tenantId: string, id: string): Promise<{ success: true }> {
    return this.revokeWhere({ id, tenantId });
  }

  /** Only the caller's own: another person's token is the same 404 as an unknown one. */
  revokeOwn(
    tenantId: string,
    userId: string,
    id: string,
  ): Promise<{ success: true }> {
    return this.revokeWhere({ id, tenantId, userId });
  }

  private async list(where: Prisma.ApiTokenWhereInput) {
    const rows = await this.prisma.apiToken.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      omit: apiTokenOmit,
    });
    return rows.map(toApiToken);
  }

  private async revokeWhere(where: {
    id: string;
    tenantId: string;
    userId?: string;
  }): Promise<{ success: true }> {
    const { count } = await this.prisma.apiToken.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      throw new NotFoundException('API token not found or already revoked');
    }
    this.logger.log({
      event: 'api_token_revoked',
      tenantId: where.tenantId,
      apiTokenId: where.id,
      byOwner: where.userId !== undefined,
    });
    return { success: true };
  }

  /**
   * The user and scopes a token stands for, or null when it is unknown, revoked or
   * expired, or its user is inactive or its tenant may not sign in (tenant-access.ts).
   */
  async validate(token: string): Promise<ApiTokenPrincipal | null> {
    if (!token.startsWith(API_TOKEN_PREFIX)) {
      return null;
    }
    const row = await this.prisma.apiToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        user: { select: { email: true, role: true, isActive: true } },
        tenant: { select: tenantAccessSelect },
      },
    });
    const now = new Date();
    if (
      !row ||
      row.revokedAt ||
      row.expiresAt <= now ||
      !row.user.isActive ||
      tenantAccessRefusal(row.tenant)
    ) {
      return null;
    }

    if (
      !row.lastUsedAt ||
      now.getTime() - row.lastUsedAt.getTime() > LAST_USED_INTERVAL_MS
    ) {
      // Best effort: a missed timestamp must not refuse the request
      await this.prisma.apiToken
        .updateMany({ where: { id: row.id }, data: { lastUsedAt: now } })
        .catch(() => undefined);
    }

    return {
      userId: row.userId,
      email: row.user.email,
      tenantId: row.tenantId,
      role: SharedUserRole[row.user.role],
      apiTokenId: row.id,
      apiTokenScopes: parseScopes(row.scopes),
      features: row.tenant.features,
    };
  }
}

/** A new token, its hash and its visible prefix (also used for Claude connections) */
export function newApiToken() {
  // 32 random bytes: a hash without salt is enough, as for refresh tokens
  const token = API_TOKEN_PREFIX + randomBytes(32).toString('base64url');
  return {
    token,
    tokenHash: hashToken(token),
    prefix: token.slice(0, VISIBLE_PREFIX_LENGTH),
  };
}

function toApiToken(row: ApiTokenRow): ApiTokenView {
  return { ...row, scopes: parseScopes(row.scopes) };
}

/** Stored scopes no longer known (a scope removed later) grant nothing. */
export function parseScopes(scopes: string[]): ApiTokenScope[] {
  return scopes.flatMap((scope) => {
    const parsed = ApiTokenScopeSchema.safeParse(scope);
    return parsed.success ? [parsed.data] : [];
  });
}
