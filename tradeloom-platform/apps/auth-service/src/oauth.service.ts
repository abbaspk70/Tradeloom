import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import {
  OAUTH_ACCESS_TOKEN_SECONDS,
  OAUTH_REFRESH_TOKEN_DAYS,
  PrismaService,
  redirectUriMatches,
} from '@app/shared';
import type {
  OAuthAuthorizeDto,
  OAuthClient,
  OAuthRedirect,
  OAuthTokenDto,
  OAuthTokenInfo,
  OAuthTokens,
  RegisterOAuthClientDto,
} from '@app/shared';
import { newApiToken, parseScopes } from './api-token.service';
import { tenantAccessRefusal, tenantAccessSelect } from './tenant-access';
import { hashToken } from './token-hash';

/** A code waits this long to be exchanged */
const CODE_TTL_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * OAuth's error codes the connector passes on to Claude (RFC 6749 5.2); a 400 whose
 * message starts with one of them is that error.
 */
const invalidGrant = (why: string) =>
  new BadRequestException(`invalid_grant: ${why}`);

/**
 * The hosted connector's sign-in (docs/design/content-agent.md 4a): registered
 * clients, codes a person approved on the consent page, and the connection's tokens.
 * A connection is an `ApiToken` row (`oauthClientId` set) so the gateway's scope
 * checks, Settings → API tokens and revoking work for it unchanged; its access token
 * lasts an hour and is renewed with the refresh token, both rotated on each renewal.
 */
@Injectable()
export class OAuthService {
  private readonly logger = new Logger(OAuthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async registerClient(dto: RegisterOAuthClientDto): Promise<OAuthClient> {
    const client = await this.prisma.oAuthClient.create({
      data: { clientName: dto.clientName, redirectUris: dto.redirectUris },
    });
    this.logger.log({ event: 'oauth_client_registered', clientId: client.id });
    return toClient(client);
  }

  async getClient(clientId: string): Promise<OAuthClient> {
    const client = await this.prisma.oAuthClient.findUnique({
      where: { id: clientId },
    });
    if (!client) {
      throw new NotFoundException('Unknown client');
    }
    return toClient(client);
  }

  /**
   * The signed-in person's answer on the consent page. The redirect URI is checked
   * against the client's registered ones before anything is sent there: an address
   * never registered gets no code and no error redirect.
   */
  async authorize(
    tenantId: string,
    userId: string,
    dto: OAuthAuthorizeDto,
  ): Promise<OAuthRedirect> {
    const client = await this.getClient(dto.clientId);
    if (
      !client.redirectUris.some((registered) =>
        redirectUriMatches(dto.redirectUri, registered),
      )
    ) {
      throw new BadRequestException(
        'The redirect address is not registered for this client',
      );
    }
    const redirect = new URL(dto.redirectUri);
    if (dto.state) redirect.searchParams.set('state', dto.state);

    if (!dto.approved) {
      redirect.searchParams.set('error', 'access_denied');
      this.logger.log({
        event: 'oauth_denied',
        tenantId,
        userId,
        clientId: client.clientId,
      });
      return { redirectUrl: redirect.toString() };
    }

    const code = randomBytes(32).toString('base64url');
    const now = Date.now();
    await this.prisma.$transaction([
      // Codes nobody exchanged are of no use: cleared as new ones are made
      this.prisma.oAuthAuthorizationCode.deleteMany({
        where: { expiresAt: { lt: new Date(now) } },
      }),
      this.prisma.oAuthAuthorizationCode.create({
        data: {
          codeHash: hashToken(code),
          clientId: client.clientId,
          tenantId,
          userId,
          redirectUri: dto.redirectUri,
          codeChallenge: dto.codeChallenge,
          scopes: dto.scopes,
          resource: dto.resource ?? null,
          expiresAt: new Date(now + CODE_TTL_MS),
        },
      }),
    ]);
    redirect.searchParams.set('code', code);
    this.logger.log({
      event: 'oauth_approved',
      tenantId,
      userId,
      clientId: client.clientId,
      scopes: dto.scopes,
    });
    return { redirectUrl: redirect.toString() };
  }

  token(dto: OAuthTokenDto): Promise<OAuthTokens> {
    return dto.grantType === 'authorization_code'
      ? this.exchangeCode(dto)
      : this.refresh(dto);
  }

  /** A code for the connection's first tokens: single use, its client, address and PKCE proof */
  private async exchangeCode(
    dto: Extract<OAuthTokenDto, { grantType: 'authorization_code' }>,
  ): Promise<OAuthTokens> {
    const code = await this.prisma.oAuthAuthorizationCode.findUnique({
      where: { codeHash: hashToken(dto.code) },
      include: { client: { select: { clientName: true } } },
    });
    if (!code || code.clientId !== dto.clientId) {
      throw invalidGrant('unknown or used code');
    }
    // Claim it first: of two requests with the code, one gets tokens
    const { count } = await this.prisma.oAuthAuthorizationCode.deleteMany({
      where: { id: code.id },
    });
    if (count === 0) throw invalidGrant('unknown or used code');
    if (code.expiresAt <= new Date()) throw invalidGrant('expired code');
    if (dto.redirectUri && dto.redirectUri !== code.redirectUri) {
      throw invalidGrant('redirect_uri does not match');
    }
    if (dto.resource && code.resource && dto.resource !== code.resource) {
      throw invalidGrant('resource does not match');
    }
    if (s256(dto.codeVerifier) !== code.codeChallenge) {
      throw invalidGrant('code_verifier does not match');
    }
    const user = await this.prisma.user.findFirst({
      where: { id: code.userId, tenantId: code.tenantId, isActive: true },
      select: { id: true, tenant: { select: tenantAccessSelect } },
    });
    if (!user || tenantAccessRefusal(user.tenant)) {
      throw invalidGrant('the account is no longer active');
    }

    const access = newApiToken();
    const refreshToken = randomBytes(32).toString('base64url');
    const now = Date.now();
    const scopes = parseScopes(code.scopes);
    const row = await this.prisma.apiToken.create({
      data: {
        tenantId: code.tenantId,
        userId: code.userId,
        oauthClientId: code.clientId,
        name: `Claude: ${code.client.clientName}`.slice(0, 100),
        scopes,
        tokenHash: access.tokenHash,
        prefix: access.prefix,
        expiresAt: new Date(now + OAUTH_ACCESS_TOKEN_SECONDS * 1000),
        refreshTokenHash: hashToken(refreshToken),
        refreshExpiresAt: new Date(now + OAUTH_REFRESH_TOKEN_DAYS * DAY_MS),
      },
      select: { id: true },
    });
    this.logger.log({
      event: 'oauth_connected',
      tenantId: code.tenantId,
      userId: code.userId,
      clientId: code.clientId,
      apiTokenId: row.id,
    });
    return tokens(access.token, refreshToken, scopes);
  }

  /** New tokens for a connection; the old pair stops working (rotation) */
  private async refresh(
    dto: Extract<OAuthTokenDto, { grantType: 'refresh_token' }>,
  ): Promise<OAuthTokens> {
    const row = await this.prisma.apiToken.findUnique({
      where: { refreshTokenHash: hashToken(dto.refreshToken) },
      include: {
        user: { select: { isActive: true } },
        tenant: { select: tenantAccessSelect },
      },
    });
    const now = Date.now();
    if (
      !row ||
      tenantAccessRefusal(row.tenant) ||
      row.oauthClientId !== dto.clientId ||
      row.revokedAt ||
      !row.refreshExpiresAt ||
      row.refreshExpiresAt.getTime() <= now ||
      !row.user.isActive
    ) {
      throw invalidGrant('unknown, revoked or expired refresh token');
    }
    const access = newApiToken();
    const refreshToken = randomBytes(32).toString('base64url');
    // Conditional on the old refresh hash: of two renewals with one token, one wins
    const { count } = await this.prisma.apiToken.updateMany({
      where: { id: row.id, refreshTokenHash: row.refreshTokenHash },
      data: {
        tokenHash: access.tokenHash,
        prefix: access.prefix,
        expiresAt: new Date(now + OAUTH_ACCESS_TOKEN_SECONDS * 1000),
        refreshTokenHash: hashToken(refreshToken),
        refreshExpiresAt: new Date(now + OAUTH_REFRESH_TOKEN_DAYS * DAY_MS),
      },
    });
    if (count === 0) {
      throw invalidGrant('unknown, revoked or expired refresh token');
    }
    return tokens(access.token, refreshToken, parseScopes(row.scopes));
  }

  /** Claude disconnecting: either token of its connection ends the connection */
  async revoke(clientId: string, token: string): Promise<{ success: true }> {
    const hash = hashToken(token);
    const { count } = await this.prisma.apiToken.updateMany({
      where: {
        oauthClientId: clientId,
        revokedAt: null,
        OR: [{ tokenHash: hash }, { refreshTokenHash: hash }],
      },
      data: { revokedAt: new Date() },
    });
    if (count > 0) {
      this.logger.log({ event: 'oauth_revoked', clientId });
    }
    // RFC 7009: an unknown token is not an error
    return { success: true };
  }

  /** The connector's check of the token a request carries (the gateway resolved it) */
  async tokenInfo(
    tenantId: string,
    apiTokenId: string,
  ): Promise<OAuthTokenInfo> {
    const row = await this.prisma.apiToken.findFirst({
      where: { id: apiTokenId, tenantId },
      select: {
        scopes: true,
        expiresAt: true,
        oauthClientId: true,
        tenant: { select: { features: true } },
      },
    });
    if (!row) {
      throw new NotFoundException('Unknown token');
    }
    return {
      scopes: parseScopes(row.scopes),
      expiresAt: row.expiresAt.toISOString(),
      clientId: row.oauthClientId,
      features: row.tenant.features,
    };
  }
}

/** PKCE S256: base64url(SHA-256(verifier)) */
export const s256 = (verifier: string) =>
  createHash('sha256').update(verifier).digest('base64url');

const tokens = (
  accessToken: string,
  refreshToken: string,
  scopes: string[],
): OAuthTokens => ({
  access_token: accessToken,
  token_type: 'Bearer',
  expires_in: OAUTH_ACCESS_TOKEN_SECONDS,
  refresh_token: refreshToken,
  scope: scopes.join(' '),
});

const toClient = (client: {
  id: string;
  clientName: string;
  redirectUris: string[];
  createdAt: Date;
}): OAuthClient => ({
  clientId: client.id,
  clientName: client.clientName,
  redirectUris: client.redirectUris,
  createdAt: client.createdAt.toISOString(),
});
