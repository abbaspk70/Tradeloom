import { Logger } from '@nestjs/common';
import { getErrorMessage } from '@app/shared';
import { normalizeShopDomain } from './shop-domain';
import { ShopifyAccessTokens } from './shopify-access-tokens';
import { ShopifyTimeoutError, ShopifyTransientError } from './shopify-errors';

// A hung connection must not hold a sync worker forever
export const REQUEST_TIMEOUT_MS = 30_000;
// Admin API version requested: the one Shopify served live on 2026-11-01. When it is
// retired, Shopify answers with its oldest supported version instead
// (X-Shopify-API-Version), which the client logs once; then pin the next one.
export const SHOPIFY_API_VERSION = '2026-01';
// Upper bound for following list cursors (100 per page → 5,000 items)
const MAX_PAGES = 50;

// One page of a Shopify connection
export interface Page<T> {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

export interface ShopifyCredentials {
  shop_domain: string;
  // A custom app's fixed token, or a Dev Dashboard app's client ID and secret
  // (its token is fetched; see ShopifyAccessTokens)
  access_token?: string;
  client_id?: string;
  client_secret?: string;
  // Checks app proxy signatures when the proxy is another app's (else client_secret)
  app_proxy_secret?: string;
  // Sales channel configuration (stored in connection credentials JSON)
  sales_channel_ids?: string[]; // Publication GIDs to publish collections to
  auto_publish_collections?: boolean; // Auto-publish after sync (default: true)
}

/**
 * Simple token bucket rate limiter
 */
class RateLimiter {
  private tokens: number;
  private lastRefill: number;

  constructor(
    private readonly maxTokens: number,
    private readonly refillRate: number, // tokens per second
  ) {
    this.tokens = maxTokens;
    this.lastRefill = Date.now();
  }

  private refill(): void {
    const now = Date.now();
    const timePassed = (now - this.lastRefill) / 1000; // seconds
    const tokensToAdd = timePassed * this.refillRate;

    this.tokens = Math.min(this.maxTokens, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }

  async waitForToken(): Promise<void> {
    this.refill();

    if (this.tokens >= 1) {
      this.tokens -= 1;
      return;
    }

    // Calculate wait time
    const tokensNeeded = 1 - this.tokens;
    const waitTime = (tokensNeeded / this.refillRate) * 1000; // milliseconds

    await new Promise((resolve) => setTimeout(resolve, waitTime));
    this.tokens = 0; // Use the token that was just refilled
  }
}

// Body of a Shopify GraphQL response
interface GraphqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

const MAX_RETRIES = 3;
const MUTATION = /^\s*mutation\b/;

// Connection failures that happen before any byte of the request is sent
const NOT_SENT_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT',
]);

// fetch() rejects with TypeError('fetch failed') and the socket error as its cause
// (an AggregateError when every address of the host was tried)
function failedBeforeSending(error: TypeError): boolean {
  const cause = error.cause as
    { code?: string; errors?: { code?: string }[] } | undefined;
  if (cause?.code && NOT_SENT_CODES.has(cause.code)) return true;
  return (
    !!cause?.errors?.length &&
    cause.errors.every((e) => !!e.code && NOT_SENT_CODES.has(e.code))
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Transport for the Shopify Admin GraphQL API: shop-domain check, rate limiting,
 * timeout, retries and cursor paging. The per-area classes (metaobjects,
 * collections, ...) send their queries through it.
 *
 * Retries never repeat a write: a query is retried on a transient failure (not a
 * timeout), a mutation only when Shopify cannot have run it (throttled, or the
 * connection failed before sending). Otherwise the ShopifyTransientError reaches the caller,
 * whose save looks the object up by handle before writing again.
 */
export class ShopifyGraphqlClient {
  private readonly logger = new Logger(ShopifyGraphqlClient.name);
  private servedVersionLogged = false;
  private readonly tokens = new ShopifyAccessTokens();

  // Rate limiter: Shopify GraphQL allows ~50 cost points per second
  // Being conservative with 2 requests per second to stay well under limits
  // Configurable via environment variables
  private readonly rateLimiter = new RateLimiter(
    parseInt(process.env.SHOPIFY_RATE_LIMIT_MAX_TOKENS || '10'),
    parseInt(process.env.SHOPIFY_RATE_LIMIT_REFILL_RATE || '2'),
  );

  async graphql<T>(
    credentials: ShopifyCredentials,
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<T> {
    // Connections are validated on write; this also covers older stored values
    const shopDomain = normalizeShopDomain(credentials.shop_domain);
    if (!shopDomain) {
      throw new Error(
        `Invalid Shopify shop domain '${credentials.shop_domain}': expected <store>.myshopify.com`,
      );
    }
    const url = `https://${shopDomain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;
    const isMutation = MUTATION.test(query);

    for (let attempt = 0; ; attempt++) {
      try {
        return await this.request<T>(
          url,
          shopDomain,
          credentials,
          query,
          variables,
        );
      } catch (error) {
        const retryable =
          error instanceof ShopifyTransientError &&
          !(error instanceof ShopifyTimeoutError) &&
          (!isMutation || !error.mayHaveRun);
        if (!retryable || attempt >= MAX_RETRIES) throw error;
        const waitMs = error.retryAfterMs ?? Math.pow(2, attempt) * 1000;
        this.logger.warn(
          `${error.message}. Retrying after ${waitMs}ms (attempt ${attempt + 1}/${MAX_RETRIES})`,
        );
        await sleep(waitMs);
      }
    }
  }

  // One request; failures are classified, not retried
  private async request<T>(
    url: string,
    shopDomain: string,
    credentials: ShopifyCredentials,
    query: string,
    variables: Record<string, unknown> | undefined,
  ): Promise<T> {
    const accessToken = await this.tokens.get(shopDomain, credentials);
    await this.rateLimiter.waitForToken();
    this.logger.debug(`Shopify GraphQL URL: ${url}`);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': accessToken,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new ShopifyTimeoutError(
          `Shopify request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`,
        );
      }
      if (error instanceof TypeError) {
        throw new ShopifyTransientError(
          `Shopify network error: ${getErrorMessage(error.cause ?? error)}`,
          !failedBeforeSending(error),
        );
      }
      throw error;
    }

    this.noteServedVersion(response);

    if (response.status === 429) {
      const retryAfter = parseInt(response.headers.get('Retry-After') ?? '');
      throw new ShopifyTransientError(
        'Rate limited by Shopify',
        false,
        Number.isFinite(retryAfter) ? retryAfter * 1000 : undefined,
      );
    }

    // A fetched token Shopify no longer accepts: Shopify ran nothing, so the
    // retry asks for a new token and sends the request again
    if (response.status === 401 && ShopifyAccessTokens.isFetched(credentials)) {
      this.tokens.forget(shopDomain, credentials);
      throw new ShopifyTransientError(
        'Shopify rejected the access token; fetching a new one',
        false,
        0,
      );
    }

    if (!response.ok) {
      const text = await response.text();
      this.logger.error(`Shopify API error: ${response.status} - ${text}`);
      if (response.status >= 500) {
        throw new ShopifyTransientError(
          `Shopify API error: ${response.status}`,
          true,
        );
      }
      throw new Error(`Shopify API error: ${response.status}`);
    }

    const result = (await response.json()) as GraphqlResponse<T>;
    if (result.errors && result.errors.length > 0) {
      // A throttled request has message "Throttled" and code THROTTLED; Shopify
      // ran none of it
      if (
        result.errors.some(
          (e) =>
            e.extensions?.code === 'THROTTLED' ||
            e.message.toLowerCase().includes('throttled'),
        )
      ) {
        throw new ShopifyTransientError('Throttled by Shopify GraphQL', false);
      }
      const errorMessage = result.errors.map((e) => e.message).join(', ');
      this.logger.error(`Shopify GraphQL errors: ${errorMessage}`);
      throw new Error(`Shopify GraphQL error: ${errorMessage}`);
    }

    return result.data as T;
  }

  // Once per process: the version Shopify served when it differs from the one asked for
  private noteServedVersion(response: Response): void {
    const served = response.headers.get('X-Shopify-API-Version');
    if (!served || served === SHOPIFY_API_VERSION || this.servedVersionLogged) {
      return;
    }
    this.servedVersionLogged = true;
    this.logger.warn({
      event: 'shopify_api_version_mismatch',
      requested: SHOPIFY_API_VERSION,
      served,
    });
  }

  /**
   * Every node of a paginated connection, following pageInfo cursors (the query
   * takes `$after: String`). `stop` ends early once a page has what the caller
   * needs; MAX_PAGES guards against a cursor that never ends.
   */
  async allPages<TData, TNode>(
    credentials: ShopifyCredentials,
    query: string,
    variables: Record<string, unknown>,
    connection: (data: TData) => Page<TNode>,
    stop: (page: TNode[]) => boolean = () => false,
  ): Promise<TNode[]> {
    const nodes: TNode[] = [];
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await this.graphql<TData>(credentials, query, {
        ...variables,
        after,
      });
      const { nodes: pageNodes, pageInfo } = connection(data);
      nodes.push(...pageNodes);
      if (!pageInfo.hasNextPage || !pageInfo.endCursor || stop(pageNodes)) {
        return nodes;
      }
      after = pageInfo.endCursor;
    }
    this.logger.warn(`Stopped paging after ${MAX_PAGES} pages`);
    return nodes;
  }

  // Whether a Shopify object (metaobject, collection, ...) still exists by its GID
  async nodeExists(
    credentials: ShopifyCredentials,
    id: string,
  ): Promise<boolean> {
    const data = await this.graphql<{ node: { id: string } | null }>(
      credentials,
      `query nodeExists($id: ID!) { node(id: $id) { id } }`,
      { id },
    );
    return data.node !== null;
  }
}
