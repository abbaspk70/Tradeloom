import { AsyncLocalStorage } from 'node:async_hooks';
import type { Response } from 'express';
import type {
  AuthorizationParams,
  OAuthServerProvider,
} from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import {
  InvalidClientMetadataError,
  InvalidGrantError,
  InvalidTokenError,
  ServerError,
  TemporarilyUnavailableError,
} from '@modelcontextprotocol/sdk/server/auth/errors.js';
import type {
  OAuthClientInformationFull,
  OAuthTokenRevocationRequest,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import {
  OAuthClientSchema,
  OAuthTokenInfoSchema,
  OAuthTokensSchema,
  SuccessResponseSchema,
  type OAuthClient,
} from '@tradeloom/contracts';
import { ApiError, TradeloomApi } from '../api';

/** The client's IP for the request being handled (the gateway rate-limits per person) */
export const requestIp = new AsyncLocalStorage<string | undefined>();

export interface ProviderOptions {
  /** The gateway's API root as the connector reaches it (inside the server's network) */
  apiUrl: string;
  /** Tradeloom's own address: where the consent page is */
  appUrl: string;
  fetchImpl?: typeof fetch;
}

/**
 * OAuth for Claude, with Tradeloom as the authorization server (docs/design/
 * content-agent.md 4a). The SDK's router speaks the protocol (metadata, registration,
 * authorize, token, revoke); this provider stores nothing itself: registrations,
 * codes and tokens live in auth-service, reached through the gateway's /oauth routes.
 * The person signs in and approves on Tradeloom's own consent page.
 */
export class TradeloomOAuthProvider implements OAuthServerProvider {
  /** auth-service checks PKCE when the code is exchanged (it holds the challenge) */
  readonly skipLocalPkceValidation = true;

  constructor(private readonly options: ProviderOptions) {}

  private api(token: string | null = null) {
    return new TradeloomApi(
      {
        apiUrl: this.options.apiUrl,
        token,
        forwardedFor: requestIp.getStore(),
      },
      this.options.fetchImpl,
    );
  }

  get clientsStore(): OAuthRegisteredClientsStore {
    return {
      getClient: async (clientId) => {
        try {
          const client = await this.api().get(
            OAuthClientSchema,
            `/oauth/clients/${encodeURIComponent(clientId)}`,
          );
          return toClientInformation(client);
        } catch (error) {
          if (error instanceof ApiError && error.status === 404)
            return undefined;
          throw upstream(error);
        }
      },
      // Every client is public: whatever it asked for, it gets no secret and uses PKCE
      registerClient: async (client) => {
        try {
          const registered = await this.api().post(
            OAuthClientSchema,
            '/oauth/clients',
            {
              clientName:
                client.client_name?.trim().slice(0, 100) || 'MCP client',
              redirectUris: client.redirect_uris,
            },
          );
          return toClientInformation(registered);
        } catch (error) {
          if (error instanceof ApiError && error.status === 400) {
            throw new InvalidClientMetadataError(stripStatus(error.message));
          }
          throw upstream(error);
        }
      },
    };
  }

  /** To Tradeloom's consent page; it sends the browser back to Claude with a code */
  async authorize(
    client: OAuthClientInformationFull,
    params: AuthorizationParams,
    res: Response,
  ): Promise<void> {
    const consent = new URL('/connect-claude', this.options.appUrl);
    consent.searchParams.set('client_id', client.client_id);
    consent.searchParams.set('redirect_uri', params.redirectUri);
    consent.searchParams.set('code_challenge', params.codeChallenge);
    if (params.state !== undefined)
      consent.searchParams.set('state', params.state);
    if (params.scopes?.length)
      consent.searchParams.set('scope', params.scopes.join(' '));
    if (params.resource)
      consent.searchParams.set('resource', params.resource.href);
    res.redirect(302, consent.href);
  }

  challengeForAuthorizationCode(): Promise<string> {
    // Never called: skipLocalPkceValidation hands the verifier to auth-service
    return Promise.reject(new ServerError('PKCE is checked by Tradeloom'));
  }

  exchangeAuthorizationCode(
    client: OAuthClientInformationFull,
    code: string,
    codeVerifier?: string,
    redirectUri?: string,
    resource?: URL,
  ): Promise<OAuthTokens> {
    if (!codeVerifier) {
      return Promise.reject(new InvalidGrantError('code_verifier is required'));
    }
    return this.token({
      grantType: 'authorization_code',
      clientId: client.client_id,
      code,
      codeVerifier,
      redirectUri: redirectUri ?? null,
      resource: resource?.href ?? null,
    });
  }

  exchangeRefreshToken(
    client: OAuthClientInformationFull,
    refreshToken: string,
  ): Promise<OAuthTokens> {
    return this.token({
      grantType: 'refresh_token',
      clientId: client.client_id,
      refreshToken,
    });
  }

  private async token(body: object): Promise<OAuthTokens> {
    try {
      return await this.api().post(OAuthTokensSchema, '/oauth/token', body);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        throw new InvalidGrantError(stripStatus(error.message));
      }
      throw upstream(error);
    }
  }

  /**
   * Every MCP request: the gateway resolves the token (unknown, expired, revoked, a
   * removed person: 401), then the connector learns its scopes and expiry.
   */
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    try {
      const info = await this.api(token).get(
        OAuthTokenInfoSchema,
        '/oauth/token-info',
      );
      return {
        token,
        clientId: info.clientId ?? 'personal-access-token',
        scopes: info.scopes,
        expiresAt: Math.floor(new Date(info.expiresAt).getTime() / 1000),
        // The shop's plan: createServer offers only its tools
        extra: { features: info.features },
      };
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        throw new InvalidTokenError('Invalid, expired or revoked token');
      }
      throw upstream(error);
    }
  }

  async revokeToken(
    client: OAuthClientInformationFull,
    request: OAuthTokenRevocationRequest,
  ): Promise<void> {
    try {
      await this.api().post(SuccessResponseSchema, '/oauth/revoke', {
        clientId: client.client_id,
        token: request.token,
      });
    } catch (error) {
      throw upstream(error);
    }
  }
}

function toClientInformation(client: OAuthClient): OAuthClientInformationFull {
  return {
    client_id: client.clientId,
    client_name: client.clientName,
    redirect_uris: client.redirectUris,
    client_id_issued_at: Math.floor(
      new Date(client.createdAt).getTime() / 1000,
    ),
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  };
}

/** "400: invalid_grant: expired code" → "invalid_grant: expired code" */
const stripStatus = (message: string) => message.replace(/^\d{3}: /, '');

/** The API failed or could not be reached: Claude may try again later */
function upstream(error: unknown) {
  if (error instanceof ApiError && error.status === 429) {
    return new TemporarilyUnavailableError(
      'Too many requests; try again in a minute',
    );
  }
  return new ServerError(
    error instanceof Error ? error.message : 'The Tradeloom API failed',
  );
}
