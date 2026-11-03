import { Logger } from '@nestjs/common';
import { getErrorMessage } from '@app/shared';
import { ShopifyTransientError } from './shopify-errors';

// Fetch a new token this long before the old one expires, so no request carries one
// that expires on the way
const RENEW_BEFORE_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

export interface AppCredentials {
  shop_domain: string;
  access_token?: string;
  client_id?: string;
  client_secret?: string;
}

interface CachedToken {
  token: Promise<string>;
  expiresAt: number;
}

/**
 * The Admin API token of a connection. A custom app installed with a fixed token
 * (`access_token`, phoneneed.se) sends that. An app from Shopify's Dev Dashboard
 * has a client ID and secret instead: its token comes from the client-credentials
 * grant and expires after 24 hours, so it is fetched, kept until shortly before it
 * expires, and fetched again. Client credentials win when both are stored, since a
 * stored token of such an app would already have expired.
 */
export class ShopifyAccessTokens {
  private readonly logger = new Logger(ShopifyAccessTokens.name);
  private readonly cache = new Map<string, CachedToken>();

  // True when the token is fetched, so a rejected one can be fetched again
  static isFetched(credentials: AppCredentials): boolean {
    return !!credentials.client_id && !!credentials.client_secret;
  }

  get(shopDomain: string, credentials: AppCredentials): Promise<string> {
    if (!ShopifyAccessTokens.isFetched(credentials)) {
      if (!credentials.access_token) {
        return Promise.reject(
          new Error(
            'The Shopify connection has neither an access token nor a client ID and secret',
          ),
        );
      }
      return Promise.resolve(credentials.access_token);
    }
    const key = this.key(shopDomain, credentials);
    const cached = this.cache.get(key);
    if (cached && Date.now() < cached.expiresAt - RENEW_BEFORE_MS) {
      return cached.token;
    }
    const token = this.fetchToken(shopDomain, credentials, key);
    // Until the answer says how long it lasts, concurrent requests share this one
    this.cache.set(key, { token, expiresAt: Infinity });
    token.catch(() => this.cache.delete(key));
    return token;
  }

  // Shopify rejected the token (revoked, or the secret was changed): the next request fetches one
  forget(shopDomain: string, credentials: AppCredentials): void {
    this.cache.delete(this.key(shopDomain, credentials));
  }

  private key(shopDomain: string, credentials: AppCredentials): string {
    return `${shopDomain}/${credentials.client_id}`;
  }

  private async fetchToken(
    shopDomain: string,
    credentials: AppCredentials,
    key: string,
  ): Promise<string> {
    let response: Response;
    try {
      response = await fetch(`https://${shopDomain}/admin/oauth/access_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: credentials.client_id ?? '',
          client_secret: credentials.client_secret ?? '',
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // Asking for a token changes nothing in the store, so it may be repeated
      throw new ShopifyTransientError(
        `Shopify token request failed: ${getErrorMessage(error)}`,
        false,
      );
    }
    if (response.status === 429 || response.status >= 500) {
      throw new ShopifyTransientError(
        `Shopify token request failed: ${response.status}`,
        false,
      );
    }
    if (!response.ok) {
      // The body names the problem (e.g. invalid_client); it holds no secret
      const detail = (await response.text()).slice(0, 200);
      throw new Error(
        `Shopify refused the app's client ID or secret (${response.status}): ${detail}`,
      );
    }
    const body = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!body.access_token) {
      throw new Error('Shopify token response had no access_token');
    }
    const lifetimeMs = (body.expires_in ?? 0) * 1000;
    const cached = this.cache.get(key);
    if (cached) cached.expiresAt = Date.now() + lifetimeMs;
    this.logger.log({
      event: 'shopify_token_fetched',
      shopDomain,
      expiresInSeconds: body.expires_in ?? null,
    });
    return body.access_token;
  }
}
