import { ShopifyAccessTokens } from './shopify-access-tokens';
import { ShopifyTransientError } from './shopify-errors';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

const SHOP = 'test-store.myshopify.com';
const app = { shop_domain: SHOP, client_id: 'id', client_secret: 'shpss_x' };
const tokenReply = (token: string, expiresIn = 86399) =>
  new Response(JSON.stringify({ access_token: token, expires_in: expiresIn }), {
    status: 200,
  });

describe('ShopifyAccessTokens', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    fetchMock = jest.fn();
    global.fetch = fetchMock;
  });
  afterEach(() => jest.useRealTimers());

  it('sends a custom app’s fixed token as it is', async () => {
    const tokens = new ShopifyAccessTokens();
    await expect(
      tokens.get(SHOP, { shop_domain: SHOP, access_token: 'shpat_fixed' }),
    ).resolves.toBe('shpat_fixed');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches a Dev Dashboard app’s token with the client-credentials grant', async () => {
    fetchMock.mockResolvedValue(tokenReply('fresh'));
    await expect(new ShopifyAccessTokens().get(SHOP, app)).resolves.toBe(
      'fresh',
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://${SHOP}/admin/oauth/access_token`);
    expect((init.body as URLSearchParams).toString()).toBe(
      'grant_type=client_credentials&client_id=id&client_secret=shpss_x',
    );
  });

  it('prefers client credentials over a stored token, which would have expired', async () => {
    fetchMock.mockResolvedValue(tokenReply('fresh'));
    await expect(
      new ShopifyAccessTokens().get(SHOP, { ...app, access_token: 'old' }),
    ).resolves.toBe('fresh');
  });

  it('reuses the token, shares one request, and renews it 5 minutes before it expires', async () => {
    const tokens = new ShopifyAccessTokens();
    fetchMock.mockResolvedValueOnce(tokenReply('first', 3600));
    const [a, b] = await Promise.all([
      tokens.get(SHOP, app),
      tokens.get(SHOP, app),
    ]);
    expect([a, b]).toEqual(['first', 'first']);
    jest.advanceTimersByTime(54 * 60_000);
    await expect(tokens.get(SHOP, app)).resolves.toBe('first');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(2 * 60_000); // 4 minutes left
    fetchMock.mockResolvedValueOnce(tokenReply('second', 3600));
    await expect(tokens.get(SHOP, app)).resolves.toBe('second');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('says plainly when Shopify refuses the client ID or secret, and asks again next time', async () => {
    const tokens = new ShopifyAccessTokens();
    fetchMock.mockResolvedValueOnce(
      new Response('{"error":"invalid_client"}', { status: 400 }),
    );
    await expect(tokens.get(SHOP, app)).rejects.toThrow(
      "Shopify refused the app's client ID or secret (400)",
    );
    fetchMock.mockResolvedValueOnce(tokenReply('fresh'));
    await expect(tokens.get(SHOP, app)).resolves.toBe('fresh');
  });

  it('treats a Shopify outage while fetching as transient', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(
      new ShopifyAccessTokens().get(SHOP, app),
    ).rejects.toBeInstanceOf(ShopifyTransientError);
  });

  it('refuses a connection with neither a token nor client credentials', async () => {
    await expect(
      new ShopifyAccessTokens().get(SHOP, { shop_domain: SHOP }),
    ).rejects.toThrow('neither an access token nor a client ID and secret');
  });
});

describe('ShopifyGraphqlClient with a fetched token', () => {
  it('fetches a new token and sends the request again when Shopify rejects the old one', async () => {
    const sentTokens: string[] = [];
    let issued = 0;
    global.fetch = jest.fn((url: string, init: RequestInit) => {
      if (url.endsWith('/admin/oauth/access_token')) {
        issued++;
        return Promise.resolve(tokenReply(`token-${issued}`));
      }
      const token = (init.headers as Record<string, string>)[
        'X-Shopify-Access-Token'
      ];
      sentTokens.push(token);
      return Promise.resolve(
        token === 'token-1'
          ? new Response('', { status: 401 })
          : new Response(JSON.stringify({ data: { shop: { id: 's' } } }), {
              status: 200,
            }),
      );
    });

    const data = await new ShopifyGraphqlClient().graphql(
      app,
      `mutation x { shop { id } }`,
    );
    expect(data).toEqual({ shop: { id: 's' } });
    expect(sentTokens).toEqual(['token-1', 'token-2']);
  });

  it('keeps a fixed token’s 401 a permanent error', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response('', { status: 401 })),
    );
    await expect(
      new ShopifyGraphqlClient().graphql(
        { shop_domain: SHOP, access_token: 'shpat_revoked' },
        `query { shop { id } }`,
      ),
    ).rejects.toThrow('Shopify API error: 401');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
