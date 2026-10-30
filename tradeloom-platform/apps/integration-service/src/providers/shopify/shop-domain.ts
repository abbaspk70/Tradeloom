// Admin API stores are always <name>.myshopify.com; anything else would send the
// access token, and server-side requests, to a host the admin typed
const SHOP_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

/** The bare shop domain (no scheme, slash or case), or null if it is not one. */
export function normalizeShopDomain(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const domain = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  return SHOP_DOMAIN.test(domain) ? domain : null;
}
