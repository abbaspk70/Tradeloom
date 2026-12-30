import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import {
  ApiTokenScopeSchema,
  ApiTokenScopesSchema,
} from './api-token.contracts';
import { TenantFeatureValues } from './records.generated';

// The hosted connector's sign-in (OAuth 2.1, docs/design/content-agent.md 4a). The
// connector speaks OAuth to Claude; these are the calls it, and the consent page,
// make to Tradeloom. Every client is public: no secret, PKCE (S256) instead.

/** An access token's lifetime; Claude renews it with the refresh token */
export const OAUTH_ACCESS_TOKEN_SECONDS = 60 * 60;
/** How long a connection lasts without being used (each renewal starts it again) */
export const OAUTH_REFRESH_TOKEN_DAYS = 30;

const RedirectUriSchema = z
  .string()
  .max(500)
  .refine(
    (uri) => {
      try {
        const url = new URL(uri);
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(
          url.hostname,
        );
        return (
          (url.protocol === 'https:' || (url.protocol === 'http:' && local)) &&
          !url.hash
        );
      } catch {
        return false;
      }
    },
    {
      message: CONTRACT_MESSAGES.redirectUri,
    },
  );

/** Dynamic client registration, as the connector forwards it */
export const RegisterOAuthClientSchema = z.strictObject({
  clientName: z.string().trim().min(1).max(100),
  redirectUris: z.array(RedirectUriSchema).min(1).max(5),
});
export type RegisterOAuthClientDto = z.infer<typeof RegisterOAuthClientSchema>;

/** The consent page's answer: the person allowed (with these scopes) or denied */
export const OAuthAuthorizeSchema = z.strictObject({
  clientId: z.string().min(1).max(100),
  redirectUri: z.string().min(1).max(500),
  codeChallenge: z.string().min(43).max(128),
  state: z.string().max(1000).nullish(),
  resource: z.string().max(500).nullish(),
  scopes: ApiTokenScopesSchema,
  approved: z.boolean(),
});
export type OAuthAuthorizeDto = z.infer<typeof OAuthAuthorizeSchema>;

export const OAuthTokenSchema = z.discriminatedUnion('grantType', [
  z.strictObject({
    grantType: z.literal('authorization_code'),
    clientId: z.string().min(1).max(100),
    code: z.string().min(1).max(200),
    codeVerifier: z.string().min(43).max(128),
    redirectUri: z.string().max(500).nullish(),
    resource: z.string().max(500).nullish(),
  }),
  z.strictObject({
    grantType: z.literal('refresh_token'),
    clientId: z.string().min(1).max(100),
    refreshToken: z.string().min(1).max(200),
  }),
]);
export type OAuthTokenDto = z.infer<typeof OAuthTokenSchema>;

export const OAuthRevokeSchema = z.strictObject({
  clientId: z.string().min(1).max(100),
  token: z.string().min(1).max(200),
});
export type OAuthRevokeDto = z.infer<typeof OAuthRevokeSchema>;

// Responses

export const OAuthClientSchema = z.object({
  clientId: z.string(),
  clientName: z.string(),
  redirectUris: z.array(z.string()),
  createdAt: z.iso.datetime(),
});
export type OAuthClient = z.infer<typeof OAuthClientSchema>;

/** Where the consent page sends the browser: Claude's redirect URI with a code, or an error */
export const OAuthRedirectSchema = z.object({ redirectUrl: z.string() });
export type OAuthRedirect = z.infer<typeof OAuthRedirectSchema>;

/** OAuth's token response (RFC 6749 names, as the connector returns them to Claude) */
export const OAuthTokensSchema = z.object({
  access_token: z.string(),
  token_type: z.literal('Bearer'),
  expires_in: z.number().int(),
  refresh_token: z.string(),
  scope: z.string(),
});
export type OAuthTokens = z.infer<typeof OAuthTokensSchema>;

/** What the connector learns about the access token a request carries */
export const OAuthTokenInfoSchema = z.object({
  scopes: z.array(ApiTokenScopeSchema),
  expiresAt: z.iso.datetime(),
  clientId: z.string().nullable(),
  // The shop's plan, so the connector offers only the tools it has (absent from an older gateway)
  features: z.array(z.enum(TenantFeatureValues)).optional(),
});
export type OAuthTokenInfo = z.infer<typeof OAuthTokenInfoSchema>;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether a redirect URI a client asks for is one it registered: exactly, or on a
 * loopback host with any port (RFC 8252 7.3: native apps such as Claude Code listen
 * on a port the system picks). The MCP SDK's authorize step checks the same way.
 */
export function redirectUriMatches(
  requested: string,
  registered: string,
): boolean {
  if (requested === registered) return true;
  let req: URL;
  let reg: URL;
  try {
    req = new URL(requested);
    reg = new URL(registered);
  } catch {
    return false;
  }
  if (!LOOPBACK_HOSTS.has(req.hostname) || !LOOPBACK_HOSTS.has(reg.hostname))
    return false;
  return (
    req.protocol === reg.protocol &&
    req.hostname === reg.hostname &&
    req.pathname === reg.pathname &&
    req.search === reg.search
  );
}
