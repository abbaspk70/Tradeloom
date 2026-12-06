import { createHmac } from 'crypto';
import {
  APP_PROXY_MAX_AGE_SECONDS,
  hasValidAppProxySignature,
  isFreshAppProxyRequest,
} from './app-proxy-signature';

// The example on shopify.dev (App proxies → Authenticate)
const SECRET = 'hush';
const QUERY = {
  extra: ['1', '2'],
  shop: 'shop-name.myshopify.com',
  logged_in_customer_id: '1',
  path_prefix: '/apps/awesome_reviews',
  timestamp: '1317327555',
};
const MESSAGE =
  'extra=1,2logged_in_customer_id=1path_prefix=/apps/awesome_reviewsshop=shop-name.myshopify.comtimestamp=1317327555';
const sign = (message: string, secret = SECRET) =>
  createHmac('sha256', secret).update(message).digest('hex');

describe('hasValidAppProxySignature', () => {
  it("accepts Shopify's documented example", () => {
    expect(
      hasValidAppProxySignature({ ...QUERY, signature: sign(MESSAGE) }, SECRET),
    ).toBe(true);
  });

  it('keeps empty values (no customer logged in)', () => {
    const query = { shop: 'a.myshopify.com', logged_in_customer_id: '' };
    expect(
      hasValidAppProxySignature(
        {
          ...query,
          signature: sign('logged_in_customer_id=shop=a.myshopify.com'),
        },
        SECRET,
      ),
    ).toBe(true);
  });

  it('refuses another secret, a changed parameter or an added one', () => {
    const signature = sign(MESSAGE);
    expect(hasValidAppProxySignature({ ...QUERY, signature }, 'other')).toBe(
      false,
    );
    expect(
      hasValidAppProxySignature(
        { ...QUERY, shop: 'evil.myshopify.com', signature },
        SECRET,
      ),
    ).toBe(false);
    expect(
      hasValidAppProxySignature({ ...QUERY, more: 'x', signature }, SECRET),
    ).toBe(false);
  });

  it('refuses a missing or malformed signature', () => {
    expect(hasValidAppProxySignature(QUERY, SECRET)).toBe(false);
    expect(
      hasValidAppProxySignature({ ...QUERY, signature: 'abc' }, SECRET),
    ).toBe(false);
    expect(
      hasValidAppProxySignature({ ...QUERY, signature: ['a', 'b'] }, SECRET),
    ).toBe(false);
  });
});

describe('isFreshAppProxyRequest', () => {
  const now = 1_800_000_000;

  it('accepts a timestamp within the allowed age, either way', () => {
    expect(isFreshAppProxyRequest({ timestamp: String(now) }, now)).toBe(true);
    expect(
      isFreshAppProxyRequest(
        { timestamp: String(now - APP_PROXY_MAX_AGE_SECONDS) },
        now,
      ),
    ).toBe(true);
    expect(isFreshAppProxyRequest({ timestamp: String(now + 30) }, now)).toBe(
      true,
    );
  });

  it('refuses an old, missing or non-numeric timestamp', () => {
    expect(
      isFreshAppProxyRequest(
        { timestamp: String(now - APP_PROXY_MAX_AGE_SECONDS - 1) },
        now,
      ),
    ).toBe(false);
    expect(isFreshAppProxyRequest({}, now)).toBe(false);
    expect(isFreshAppProxyRequest({ timestamp: 'soon' }, now)).toBe(false);
  });
});
