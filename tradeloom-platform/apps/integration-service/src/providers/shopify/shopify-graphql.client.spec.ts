import { ShopifyGraphqlClient } from './shopify-graphql.client';
import { ShopifyTransientError } from './shopify-errors';

const credentials = {
  shop_domain: 'test-store.myshopify.com',
  access_token: 'token',
};
const QUERY = `query collectionByHandle($handle: String!) { collectionByHandle(handle: $handle) { id } }`;
const MUTATION = `
  mutation collectionCreate($input: CollectionInput!) {
    collectionCreate(input: $input) { collection { id } }
  }`;

const ok = (data: unknown) =>
  new Response(JSON.stringify({ data }), { status: 200 });
const status = (code: number, headers: Record<string, string> = {}) =>
  new Response('{}', { status: code, headers });
const throttled = () =>
  new Response(
    JSON.stringify({
      errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }],
    }),
    { status: 200 },
  );
// What fetch() rejects with when the socket fails
const networkError = (code: string) =>
  Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error(code), { code }),
  });

describe('ShopifyGraphqlClient retries', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock = jest.fn();
    global.fetch = fetchMock;
  });
  afterEach(() => jest.useRealTimers());

  // Runs a request to the end, backoff waits included
  async function run(query: string) {
    const outcome = new ShopifyGraphqlClient().graphql(credentials, query).then(
      (data) => ({ data, error: undefined }),
      (error: unknown) => ({ data: undefined, error }),
    );
    await jest.runAllTimersAsync();
    return outcome;
  }

  it('never re-sends a mutation after a connection dropped mid-request', async () => {
    fetchMock.mockRejectedValue(networkError('ECONNRESET'));
    const { error } = await run(MUTATION);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ShopifyTransientError);
    expect(error).toMatchObject({ mayHaveRun: true });
  });

  it('re-sends a mutation whose connection failed before sending', async () => {
    fetchMock
      .mockRejectedValueOnce(networkError('ECONNREFUSED'))
      .mockRejectedValueOnce(
        Object.assign(new TypeError('fetch failed'), {
          // Every address of the host refused
          cause: Object.assign(new AggregateError([]), {
            errors: [{ code: 'ECONNREFUSED' }, { code: 'ENOTFOUND' }],
          }),
        }),
      )
      .mockResolvedValueOnce(ok({ collectionCreate: { id: 'c1' } }));
    const { data } = await run(MUTATION);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(data).toEqual({ collectionCreate: { id: 'c1' } });
  });

  it('retries a query after a dropped connection or a 5xx', async () => {
    fetchMock
      .mockRejectedValueOnce(networkError('ECONNRESET'))
      .mockResolvedValueOnce(status(503))
      .mockResolvedValueOnce(ok({ collectionByHandle: null }));
    const { data } = await run(QUERY);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(data).toEqual({ collectionByHandle: null });
  });

  it('reports a timeout as transient without retrying it, even for a query', async () => {
    fetchMock.mockRejectedValueOnce(
      new DOMException('timed out', 'TimeoutError'),
    );
    const { error } = await run(QUERY);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ShopifyTransientError);
  });

  it('does not retry a mutation after a 5xx or a timeout: Shopify may have run it', async () => {
    fetchMock.mockResolvedValueOnce(status(502));
    expect((await run(MUTATION)).error).toMatchObject({
      message: 'Shopify API error: 502',
      mayHaveRun: true,
    });

    fetchMock.mockRejectedValueOnce(
      new DOMException('timed out', 'TimeoutError'),
    );
    expect((await run(MUTATION)).error).toBeInstanceOf(ShopifyTransientError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a throttled mutation, waiting as long as Retry-After asks', async () => {
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    fetchMock
      .mockResolvedValueOnce(status(429, { 'Retry-After': '4' }))
      .mockResolvedValueOnce(throttled())
      .mockResolvedValueOnce(ok({ collectionCreate: { id: 'c1' } }));
    const { data } = await run(MUTATION);

    expect(data).toEqual({ collectionCreate: { id: 'c1' } });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const waits = setTimeoutSpy.mock.calls.map(([, ms]) => ms);
    expect(waits).toContain(4000);
  });

  it('gives up after three retries with a transient error', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(status(429)));
    const { error } = await run(MUTATION);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(error).toMatchObject({
      message: 'Rate limited by Shopify',
      mayHaveRun: false,
    });
  });

  it('does not retry permanent errors', async () => {
    fetchMock.mockResolvedValueOnce(status(401));
    const unauthorized = await run(QUERY);
    expect(unauthorized.error).not.toBeInstanceOf(ShopifyTransientError);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ errors: [{ message: 'Field x does not exist' }] }),
      ),
    );
    const invalid = await run(QUERY);
    expect(invalid.error).toMatchObject({
      message: 'Shopify GraphQL error: Field x does not exist',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refuses a shop domain outside myshopify.com without a request', async () => {
    const { error } = await (async () => {
      const outcome = new ShopifyGraphqlClient()
        .graphql({ ...credentials, shop_domain: 'evil.example.com' }, QUERY)
        .then(
          () => ({ error: undefined }),
          (e: unknown) => ({ error: e }),
        );
      await jest.runAllTimersAsync();
      return outcome;
    })();
    expect(error).toBeInstanceOf(Error);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs once when Shopify serves another API version than requested', async () => {
    const versioned = () =>
      new Response(JSON.stringify({ data: {} }), {
        status: 200,
        headers: { 'X-Shopify-API-Version': '2025-01' },
      });
    fetchMock.mockImplementation(() => Promise.resolve(versioned()));
    const client = new ShopifyGraphqlClient();
    const warn = jest
      .spyOn(
        (client as unknown as { logger: { warn: (m: unknown) => void } })
          .logger,
        'warn',
      )
      .mockImplementation(() => undefined);

    for (let i = 0; i < 2; i++) {
      const done = client.graphql(credentials, QUERY);
      await jest.runAllTimersAsync();
      await done;
    }

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith({
      event: 'shopify_api_version_mismatch',
      requested: '2024-01',
      served: '2025-01',
    });
  });
});
