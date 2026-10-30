import { Logger } from '@nestjs/common';
import { normalizeShopDomain } from './shop-domain';

// A hung connection must not hold a sync worker forever
export const REQUEST_TIMEOUT_MS = 30_000;
// Upper bound for following list cursors (100 per page → 5,000 items)
const MAX_PAGES = 50;

// One page of a Shopify connection
export interface Page<T> {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

export interface ShopifyCredentials {
  shop_domain: string;
  access_token: string;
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

/**
 * Transport for the Shopify Admin GraphQL API: shop-domain check, rate limiting,
 * timeout, retries (429, throttling, network errors) and cursor paging. The
 * per-area classes (metaobjects, collections, ...) send their queries through it.
 */
export class ShopifyGraphqlClient {
  private readonly logger = new Logger(ShopifyGraphqlClient.name);

  // Rate limiter: Shopify GraphQL allows ~50 cost points per second
  // Being conservative with 2 requests per second to stay well under limits
  // Configurable via environment variables
  private readonly rateLimiter = new RateLimiter(
    parseInt(process.env.SHOPIFY_RATE_LIMIT_MAX_TOKENS || '10'),
    parseInt(process.env.SHOPIFY_RATE_LIMIT_REFILL_RATE || '2'),
  );

  /**
   * Execute a GraphQL query against the Shopify Admin API with retry logic
   * Includes rate limiting to prevent hitting Shopify API limits
   */
  async graphql<T>(
    credentials: ShopifyCredentials,
    query: string,
    variables?: Record<string, unknown>,
    retryCount = 0,
  ): Promise<T> {
    const maxRetries = 3;

    // Wait for rate limiter
    await this.rateLimiter.waitForToken();

    // Connections are validated on write; this also covers older stored values
    const shopDomain = normalizeShopDomain(credentials.shop_domain);
    if (!shopDomain) {
      throw new Error(
        `Invalid Shopify shop domain '${credentials.shop_domain}': expected <store>.myshopify.com`,
      );
    }

    const url = `https://${shopDomain}/admin/api/2024-01/graphql.json`;
    this.logger.debug(`Shopify GraphQL URL: ${url}`);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': credentials.access_token,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      // Handle rate limiting with retry
      if (response.status === 429) {
        if (retryCount < maxRetries) {
          const retryAfter = response.headers.get('Retry-After');
          const waitTime = retryAfter
            ? parseInt(retryAfter) * 1000
            : Math.pow(2, retryCount) * 1000;

          this.logger.warn(
            `Rate limited by Shopify. Retrying after ${waitTime}ms (attempt ${retryCount + 1}/${maxRetries})`,
          );
          await new Promise((resolve) => setTimeout(resolve, waitTime));

          return this.graphql<T>(credentials, query, variables, retryCount + 1);
        } else {
          throw new Error(
            `Shopify API rate limit exceeded after ${maxRetries} retries`,
          );
        }
      }

      if (!response.ok) {
        const text = await response.text();
        this.logger.error(`Shopify API error: ${response.status} - ${text}`);
        throw new Error(`Shopify API error: ${response.status}`);
      }

      const result = (await response.json()) as GraphqlResponse<T>;

      // Check for throttling errors in GraphQL response
      if (result.errors && result.errors.length > 0) {
        const errorMessage = result.errors.map((e) => e.message).join(', ');

        // Shopify answers a throttled query with message "Throttled" and code
        // THROTTLED; the old check ('throttled' / 'THROTTLED') matched neither
        if (
          result.errors.some(
            (e) =>
              e.extensions?.code === 'THROTTLED' ||
              e.message.toLowerCase().includes('throttled'),
          )
        ) {
          if (retryCount < maxRetries) {
            const waitTime = Math.pow(2, retryCount) * 1000;
            this.logger.warn(
              `Throttled by Shopify GraphQL. Retrying after ${waitTime}ms (attempt ${retryCount + 1}/${maxRetries})`,
            );
            await new Promise((resolve) => setTimeout(resolve, waitTime));

            return this.graphql<T>(
              credentials,
              query,
              variables,
              retryCount + 1,
            );
          }
        }

        this.logger.error(`Shopify GraphQL errors: ${errorMessage}`);
        throw new Error(`Shopify GraphQL error: ${errorMessage}`);
      }

      return result.data as T;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new Error(
          `Shopify request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`,
        );
      }
      // Retry on network errors
      if (retryCount < maxRetries && error instanceof TypeError) {
        const waitTime = Math.pow(2, retryCount) * 1000;
        this.logger.warn(
          `Network error. Retrying after ${waitTime}ms (attempt ${retryCount + 1}/${maxRetries})`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitTime));

        return this.graphql<T>(credentials, query, variables, retryCount + 1);
      }

      throw error;
    }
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
