/**
 * A Shopify failure that may succeed when tried again later: rate limits, 5xx,
 * timeouts and dropped connections. Anything else (userErrors, other 4xx, GraphQL
 * validation) is a plain Error and will fail the same way again.
 */
export class ShopifyTransientError extends Error {
  constructor(
    message: string,
    // False only when Shopify cannot have run the request (throttled, or the
    // connection failed before it was sent): only then may a mutation be re-sent
    readonly mayHaveRun: boolean,
    // Wait Shopify asked for (Retry-After), if any
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'ShopifyTransientError';
  }
}

/**
 * No answer within REQUEST_TIMEOUT_MS. Transient, but not retried in the client: a
 * hung Shopify would hold a sync worker for the full timeout on every attempt.
 */
export class ShopifyTimeoutError extends ShopifyTransientError {
  constructor(message: string) {
    super(message, true);
    this.name = 'ShopifyTimeoutError';
  }
}
