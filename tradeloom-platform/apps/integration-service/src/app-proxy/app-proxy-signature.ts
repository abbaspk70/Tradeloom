import { createHmac, timingSafeEqual } from 'crypto';

/** A request through the app proxy older (or further ahead) than this is refused. */
export const APP_PROXY_MAX_AGE_SECONDS = 5 * 60;

export type AppProxyQuery = Record<string, string | string[]>;

/**
 * Whether Shopify signed this app proxy query with the app's client secret
 * (shopify.dev → App proxies → Authenticate: every parameter but `signature`, values
 * decoded, a repeated key's values joined with commas, `key=value` strings sorted and
 * concatenated without a separator, HMAC-SHA256 in hex).
 */
export function hasValidAppProxySignature(
  query: AppProxyQuery,
  secret: string,
): boolean {
  const signature = query.signature;
  if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) {
    return false;
  }
  const message = Object.entries(query)
    .filter(([key]) => key !== 'signature')
    .map(
      ([key, value]) =>
        `${key}=${Array.isArray(value) ? value.join(',') : value}`,
    )
    .sort()
    .join('');
  const expected = createHmac('sha256', secret).update(message).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

/** Whether the query's `timestamp` is within the allowed age of `nowSeconds`. */
export function isFreshAppProxyRequest(
  query: AppProxyQuery,
  nowSeconds: number,
): boolean {
  const timestamp = Number(query.timestamp);
  return (
    Number.isInteger(timestamp) &&
    Math.abs(nowSeconds - timestamp) <= APP_PROXY_MAX_AGE_SECONDS
  );
}
