import { ShopifyApiService } from './shopify-api.service';
import type { ShopifyCredentials } from './shopify-api.service';
import { downloadPublicUrl } from '../safe-download';
import { SHOPIFY_API_VERSION } from './shopify-graphql.client';

// Characterization specs: they pin the GraphQL each method sends (snapshots) and
// how it reads Shopify's replies, so splitting this file cannot change either.

jest.mock('../safe-download', () => ({ downloadPublicUrl: jest.fn() }));

const credentials: ShopifyCredentials = {
  shop_domain: 'test-store.myshopify.com',
  access_token: 'shpat_test',
};
const ENDPOINT = `https://test-store.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

interface SentRequest {
  url: string;
  query: string;
  variables: unknown;
  init: RequestInit;
}

const reply = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers });

describe('ShopifyApiService', () => {
  let service: ShopifyApiService;
  let sent: SentRequest[];
  let replies: Array<Response | Error | DOMException>;

  beforeEach(() => {
    service = new ShopifyApiService();
    sent = [];
    replies = [];
    jest.spyOn(global, 'fetch').mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === ENDPOINT) {
        const body = JSON.parse(init?.body as string) as {
          query: string;
          variables?: unknown;
        };
        sent.push({
          url,
          // Whitespace-insensitive, so re-indenting a query is not a change
          query: body.query.replace(/\s+/g, ' ').trim(),
          variables: body.variables,
          init: init ?? {},
        });
      } else {
        sent.push({ url, query: '', variables: undefined, init: init ?? {} });
      }
      const next = replies.shift();
      if (!next) throw new Error(`No scripted reply for ${url}`);
      // Anything but a Response is thrown (a DOMException is not an Error in Jest)
      return next instanceof Response
        ? Promise.resolve(next)
        : Promise.reject(next);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const graphqlData = (data: unknown) => replies.push(reply({ data }));
  const lastRequest = () => sent[sent.length - 1];
  const requests = () =>
    sent.map(({ query, variables }) => ({ query, variables }));

  describe('graphql transport', () => {
    it('posts to the store’s Admin API with the token and a timeout', async () => {
      graphqlData({ ok: true });
      await service.graphql(credentials, 'query { shop { id } }', { a: 1 });

      const { url, init } = lastRequest();
      expect(url).toBe(ENDPOINT);
      expect(init.method).toBe('POST');
      expect(init.headers).toEqual({
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': 'shpat_test',
      });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('normalises the shop domain and refuses anything else', async () => {
      graphqlData({});
      await service.graphql(
        { ...credentials, shop_domain: 'https://Test-Store.myshopify.com/' },
        'query { shop { id } }',
      );
      expect(lastRequest().url).toBe(ENDPOINT);

      await expect(
        service.graphql(
          { ...credentials, shop_domain: 'evil.example.com' },
          'query { shop { id } }',
        ),
      ).rejects.toThrow(/Invalid Shopify shop domain/);
    });

    it('returns data, and throws GraphQL errors and HTTP errors', async () => {
      graphqlData({ value: 42 });
      await expect(service.graphql(credentials, 'q')).resolves.toEqual({
        value: 42,
      });

      replies.push(reply({ errors: [{ message: 'Field x missing' }] }));
      await expect(service.graphql(credentials, 'q')).rejects.toThrow(
        'Shopify GraphQL error: Field x missing',
      );

      replies.push(new Response('denied', { status: 401 }));
      await expect(service.graphql(credentials, 'q')).rejects.toThrow(
        'Shopify API error: 401',
      );
    });

    it('retries a 429 after Retry-After, up to 3 times', async () => {
      replies.push(reply({}, 429, { 'Retry-After': '0' }));
      graphqlData({ ok: true });
      await expect(service.graphql(credentials, 'q')).resolves.toEqual({
        ok: true,
      });
      expect(sent).toHaveLength(2);

      sent = [];
      for (let i = 0; i < 4; i++) {
        replies.push(reply({}, 429, { 'Retry-After': '0' }));
      }
      await expect(service.graphql(credentials, 'q')).rejects.toThrow(
        'Rate limited by Shopify',
      );
      expect(sent).toHaveLength(4);
    });

    it('retries throttled GraphQL errors and network errors with backoff', async () => {
      jest.useFakeTimers();
      // Shopify's real throttle reply
      replies.push(
        reply({
          errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }],
        }),
      );
      replies.push(new TypeError('fetch failed'));
      graphqlData({ ok: true });

      const result = service.graphql(credentials, 'q');
      await jest.advanceTimersByTimeAsync(1000); // throttled: 2^0 s
      await jest.advanceTimersByTimeAsync(2000); // network: 2^1 s
      await expect(result).resolves.toEqual({ ok: true });
      expect(sent).toHaveLength(3);
    });

    it('reports a timeout without retrying it', async () => {
      replies.push(new DOMException('aborted', 'TimeoutError'));
      await expect(service.graphql(credentials, 'q')).rejects.toThrow(
        'Shopify request timed out after 30s',
      );
      expect(sent).toHaveLength(1);
    });
  });

  describe('definitions', () => {
    it('lists metaobject definitions', async () => {
      graphqlData({
        metaobjectDefinitions: {
          nodes: [{ id: 'd1', type: 'page', name: 'Page', description: 'D' }],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      });
      await expect(
        service.getMetaobjectDefinitions(credentials),
      ).resolves.toEqual([{ key: 'page', label: 'Page', description: 'D' }]);
      expect(requests()).toMatchSnapshot();
    });

    it('maps metaobject field definitions to internal types', async () => {
      graphqlData({
        metaobjectDefinitionByType: {
          fieldDefinitions: [
            {
              key: 'body',
              name: 'Body',
              required: true,
              type: { name: 'rich_text_field' },
              validations: [],
            },
            {
              key: 'other',
              name: 'Other',
              required: false,
              type: { name: 'unknown_type' },
              validations: [],
            },
          ],
        },
      });
      await expect(
        service.getMetaobjectFieldDefinitions(credentials, 'page'),
      ).resolves.toEqual([
        {
          key: 'fields.body',
          label: 'Body',
          type: 'html',
          required: true,
          description: undefined,
          providerType: 'rich_text_field',
          referencedDefinitionId: undefined,
        },
        {
          key: 'fields.other',
          label: 'Other',
          type: 'string',
          required: false,
          description: undefined,
          providerType: 'unknown_type',
          referencedDefinitionId: undefined,
        },
      ]);
      expect(requests()).toMatchSnapshot();

      graphqlData({ metaobjectDefinitionByType: null });
      await expect(
        service.getMetaobjectFieldDefinitions(credentials, 'missing'),
      ).resolves.toEqual([]);
    });

    it('lists metafield definitions for an owner type', async () => {
      graphqlData({
        metafieldDefinitions: {
          nodes: [
            {
              name: 'Price',
              namespace: 'custom',
              key: 'price',
              type: { name: 'number_decimal' },
              validations: [],
            },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      });
      await expect(
        service.getMetafieldDefinitions(credentials, 'COLLECTION'),
      ).resolves.toEqual([
        {
          key: 'metafields.custom.price',
          label: 'Price',
          type: 'number',
          required: false,
          description: 'Namespace: custom',
          providerType: 'number_decimal',
          referencedDefinitionId: undefined,
        },
      ]);
      expect(requests()).toMatchSnapshot();
    });
  });

  describe('metaobjects', () => {
    const created = { id: 'gid://shopify/Metaobject/1', handle: 'h' };
    // Nested "fields" are flattened; non-string values are JSON-encoded
    const fields = {
      fields: { title: 'T', count: 3, tags: ['a'] },
      extra: 'x',
    };

    it('creates, updates and upserts with flattened fields', async () => {
      graphqlData({
        metaobjectCreate: { metaobject: created, userErrors: [] },
      });
      graphqlData({
        metaobjectUpdate: { metaobject: created, userErrors: [] },
      });
      graphqlData({
        metaobjectUpsert: { metaobject: created, userErrors: [] },
      });

      await expect(
        service.createMetaobject(credentials, 'page', 'h', fields),
      ).resolves.toEqual(created);
      await expect(
        service.updateMetaobject(credentials, created.id, fields),
      ).resolves.toEqual(created);
      await expect(
        service.upsertMetaobject(credentials, 'page', 'h', fields, {
          onlineStore: { templateSuffix: 'alt' },
        }),
      ).resolves.toEqual(created);
      expect(requests()).toMatchSnapshot();
    });

    it('redirects a renamed metaobject only when it has an online store page', async () => {
      const metaobjectVariables = () =>
        (lastRequest().variables as { metaobject: Record<string, unknown> })
          .metaobject;
      const page = { onlineStore: { templateSuffix: 'alt' } };

      graphqlData({
        metaobjectUpdate: { metaobject: created, userErrors: [] },
      });
      await service.saveMetaobject(
        credentials,
        'page',
        'h2',
        {},
        page,
        created.id,
      );
      expect(metaobjectVariables()).toMatchObject({
        handle: 'h2',
        redirectNewHandle: true,
      });

      graphqlData({
        metaobjectUpdate: { metaobject: created, userErrors: [] },
      });
      await service.saveMetaobject(
        credentials,
        'page',
        'h2',
        {},
        undefined,
        created.id,
      );
      expect(metaobjectVariables()).not.toHaveProperty('redirectNewHandle');

      // Field-only updates (Stage 2) never rename
      graphqlData({
        metaobjectUpdate: { metaobject: created, userErrors: [] },
      });
      await service.updateMetaobject(
        credentials,
        created.id,
        {},
        { capabilities: page },
      );
      expect(metaobjectVariables()).not.toHaveProperty('redirectNewHandle');
    });

    it('throws user errors and missing results', async () => {
      graphqlData({
        metaobjectUpsert: {
          metaobject: null,
          userErrors: [{ field: ['handle'], message: 'Handle taken' }],
        },
      });
      await expect(
        service.upsertMetaobject(credentials, 'page', 'h', {}),
      ).rejects.toThrow('Failed to upsert metaobject: Handle taken');

      graphqlData({ metaobjectCreate: { metaobject: null, userErrors: [] } });
      await expect(
        service.createMetaobject(credentials, 'page', 'h', {}),
      ).rejects.toThrow('Failed to create metaobject: no metaobject returned');
    });

    it('deletes, throwing user errors', async () => {
      graphqlData({ metaobjectDelete: { deletedId: 'x', userErrors: [] } });
      await service.deleteMetaobject(credentials, 'gid://shopify/Metaobject/1');
      expect(requests()).toMatchSnapshot();

      graphqlData({
        metaobjectDelete: {
          deletedId: null,
          userErrors: [{ field: ['id'], message: 'Not found' }],
        },
      });
      await expect(
        service.deleteMetaobject(credentials, 'gid://shopify/Metaobject/1'),
      ).rejects.toThrow('Failed to delete metaobject: Not found');
    });
  });

  describe('collections', () => {
    const collection = { id: 'gid://shopify/Collection/1', handle: 'c' };
    const input = {
      title: 'C',
      ruleSet: {
        appliedDisjunctively: false,
        rules: [{ column: 'TAG', relation: 'EQUALS', condition: 'c' }],
      },
    };

    it('upserts by updating the collection found by handle', async () => {
      graphqlData({ collectionByHandle: collection });
      graphqlData({ collectionUpdate: { collection, userErrors: [] } });
      await expect(
        service.upsertCollection(credentials, 'c', input),
      ).resolves.toEqual(collection);
      expect(requests()).toMatchSnapshot();
    });

    it('upserts by creating when no collection has the handle', async () => {
      graphqlData({ collectionByHandle: null });
      graphqlData({ collectionCreate: { collection, userErrors: [] } });
      await expect(
        service.upsertCollection(credentials, 'c', input),
      ).resolves.toEqual(collection);
      expect(requests()).toMatchSnapshot();
    });

    it('deletes collections and products, throwing user errors', async () => {
      graphqlData({
        collectionDelete: { deletedCollectionId: 'x', userErrors: [] },
      });
      graphqlData({ productDelete: { deletedProductId: 'x', userErrors: [] } });
      await service.deleteCollection(credentials, collection.id);
      await service.deleteProduct(credentials, 'gid://shopify/Product/1');
      expect(requests()).toMatchSnapshot();

      graphqlData({
        collectionDelete: {
          deletedCollectionId: null,
          userErrors: [{ field: ['id'], message: 'Not found' }],
        },
      });
      await expect(
        service.deleteCollection(credentials, collection.id),
      ).rejects.toThrow('Failed to delete collection: Not found');
    });
  });

  describe('image upload', () => {
    it('downloads safely, stages an upload with the real media type, then creates the file', async () => {
      jest.mocked(downloadPublicUrl).mockResolvedValue({
        body: Buffer.from('png-bytes'),
        contentType: 'image/png',
      });
      graphqlData({
        stagedUploadsCreate: {
          stagedTargets: [
            {
              url: 'https://upload.example/staged',
              resourceUrl: 'https://upload.example/resource',
              parameters: [
                { name: 'key', value: 'k' },
                { name: 'x-goog-acl', value: 'private' },
              ],
            },
          ],
          userErrors: [],
        },
      });
      replies.push(new Response('', { status: 200 }));
      graphqlData({
        fileCreate: {
          files: [{ id: 'gid://shopify/MediaImage/1', image: { url: 'u' } }],
          userErrors: [],
        },
      });

      await expect(
        service.uploadImageFromUrl(
          credentials,
          'https://cdn.example/a.png',
          'a.png',
        ),
      ).resolves.toEqual({ id: 'gid://shopify/MediaImage/1', url: 'u' });

      expect(downloadPublicUrl).toHaveBeenCalledWith(
        'https://cdn.example/a.png',
        { maxBytes: 20 * 1024 * 1024, timeoutMs: 30_000 },
      );
      const put = sent[1];
      expect(put.url).toBe('https://upload.example/staged');
      expect(put.init.method).toBe('PUT');
      expect(put.init.headers).toEqual({ 'x-goog-acl': 'private' });
      expect(requests().filter((r) => r.query)).toMatchSnapshot();
    });

    it('refuses a response that is not an image before staging anything', async () => {
      jest.mocked(downloadPublicUrl).mockResolvedValue({
        body: Buffer.from('{}'),
        contentType: 'application/json',
      });
      await expect(
        service.uploadImageFromUrl(credentials, 'https://cdn.example/a.png'),
      ).rejects.toThrow(/did not return an image \(application\/json\)/);
      expect(sent).toHaveLength(0);
    });
  });

  describe('publications', () => {
    it('lists publications', async () => {
      const nodes = [
        {
          id: 'gid://shopify/Publication/1',
          name: 'Online Store',
          supportsFuturePublishing: true,
        },
      ];
      graphqlData({ publications: { nodes } });
      await expect(service.getPublications(credentials)).resolves.toEqual(
        nodes,
      );
      expect(requests()).toMatchSnapshot();
    });

    it('publishes, returning user errors and failures instead of throwing', async () => {
      await expect(
        service.publishCollection(
          credentials,
          'gid://shopify/Collection/1',
          [],
        ),
      ).resolves.toEqual({ published: [], errors: [] });
      expect(sent).toHaveLength(0);

      graphqlData({ publishablePublish: { publishable: {}, userErrors: [] } });
      await expect(
        service.publishCollection(credentials, 'gid://shopify/Collection/1', [
          'p1',
        ]),
      ).resolves.toEqual({ published: ['p1'], errors: [] });
      expect(requests()).toMatchSnapshot();

      graphqlData({
        publishablePublish: {
          publishable: null,
          userErrors: [{ field: ['id'], message: 'Nope' }],
        },
      });
      await expect(
        service.publishCollection(credentials, 'gid://shopify/Collection/1', [
          'p1',
        ]),
      ).resolves.toEqual({ published: [], errors: ['Nope'] });

      replies.push(new Response('', { status: 500 }));
      await expect(
        service.publishCollection(credentials, 'gid://shopify/Collection/1', [
          'p1',
        ]),
      ).resolves.toEqual({ published: [], errors: ['Shopify API error: 500'] });
    });

    it('unpublishes and reads publication status', async () => {
      graphqlData({
        publishableUnpublish: { publishable: {}, userErrors: [] },
      });
      await service.unpublishCollection(
        credentials,
        'gid://shopify/Collection/1',
        ['p1'],
      );
      graphqlData({
        collection: {
          id: 'gid://shopify/Collection/1',
          resourcePublicationsV2: {
            nodes: [
              { publication: { id: 'p1', name: 'A' }, isPublished: true },
              { publication: { id: 'p2', name: 'B' }, isPublished: false },
            ],
          },
        },
      });
      await expect(
        service.getCollectionPublicationStatus(
          credentials,
          'gid://shopify/Collection/1',
        ),
      ).resolves.toEqual(['p1']);
      expect(requests()).toMatchSnapshot();

      graphqlData({ collection: null });
      await expect(
        service.getCollectionPublicationStatus(
          credentials,
          'gid://shopify/Collection/2',
        ),
      ).resolves.toEqual([]);
    });
  });

  describe('menus', () => {
    const menu = {
      id: 'gid://shopify/Menu/2',
      title: 'Main',
      handle: 'main',
      items: [],
    };

    it('finds a menu by listing menus, then loads it by id', async () => {
      graphqlData({
        menus: {
          nodes: [
            { id: 'gid://shopify/Menu/1', title: 'Footer', handle: 'footer' },
            { id: menu.id, title: 'Main', handle: 'main' },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      });
      graphqlData({ menu });
      await expect(
        service.findMenuByHandle(credentials, 'main'),
      ).resolves.toEqual(menu);
      expect(requests()).toMatchSnapshot();

      graphqlData({
        menus: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
      });
      await expect(
        service.findMenuByHandle(credentials, 'main'),
      ).resolves.toBeNull();
    });

    it('creates and updates menus, throwing user errors', async () => {
      const items = [{ title: 'Home', type: 'FRONTPAGE' as const }];
      graphqlData({
        menuCreate: { menu: { id: menu.id, handle: 'main' }, userErrors: [] },
      });
      graphqlData({
        menuUpdate: { menu: { id: menu.id, handle: 'main' }, userErrors: [] },
      });
      await service.createMenu(credentials, 'Main', 'main', items);
      await service.updateMenu(credentials, menu.id, 'Main', items);
      expect(requests()).toMatchSnapshot();

      graphqlData({
        menuCreate: {
          menu: null,
          userErrors: [{ field: ['handle'], message: 'Taken', code: 'TAKEN' }],
        },
      });
      await expect(
        service.createMenu(credentials, 'Main', 'main', items),
      ).rejects.toThrow('Shopify menuCreate failed: Taken');
    });
  });

  describe('saving synced items (D1: a renamed slug must not leave the old item live)', () => {
    const id = 'gid://shopify/Metaobject/1';
    const saved = { id, handle: 'new-slug' };
    const save = () =>
      service.saveMetaobject(
        credentials,
        'page',
        'new-slug',
        { title: 'T' },
        undefined,
        id,
      );

    it('updates the stored metaobject by id, renaming its handle', async () => {
      graphqlData({ metaobjectUpdate: { metaobject: saved, userErrors: [] } });
      await expect(save()).resolves.toEqual(saved);
      expect(requests()).toHaveLength(1);
      expect(requests()[0].variables).toEqual({
        id,
        metaobject: {
          handle: 'new-slug',
          fields: [{ key: 'title', value: 'T' }],
        },
      });
    });

    it('falls back to the handle when the stored metaobject is gone from Shopify', async () => {
      graphqlData({
        metaobjectUpdate: {
          metaobject: null,
          userErrors: [{ field: ['id'], message: 'Record not found' }],
        },
      });
      graphqlData({ node: null });
      graphqlData({
        metaobjectUpsert: {
          metaobject: { id: 'gid://shopify/Metaobject/2', handle: 'new-slug' },
          userErrors: [],
        },
      });
      await expect(save()).resolves.toEqual({
        id: 'gid://shopify/Metaobject/2',
        handle: 'new-slug',
      });
      expect(requests().map((r) => r.query.split(/[ ({]/)[1])).toEqual([
        'metaobjectUpdate',
        'nodeExists',
        'metaobjectUpsert',
      ]);
    });

    it('throws an update error for a metaobject that still exists (e.g. handle taken)', async () => {
      graphqlData({
        metaobjectUpdate: {
          metaobject: null,
          userErrors: [
            { field: ['handle'], message: 'Handle has already been taken' },
          ],
        },
      });
      graphqlData({ node: { id } });
      await expect(save()).rejects.toThrow('Handle has already been taken');
      // Never written over another metaobject by handle
      expect(requests()).toHaveLength(2);
    });

    it('upserts by handle when nothing was synced before', async () => {
      graphqlData({ metaobjectUpsert: { metaobject: saved, userErrors: [] } });
      await service.saveMetaobject(
        credentials,
        'page',
        'new-slug',
        {},
        undefined,
        null,
      );
      expect(requests()[0].query).toMatch(/^mutation metaobjectUpsert/);
    });

    it('updates the stored collection by id with its new handle, without a lookup by handle', async () => {
      const collection = {
        id: 'gid://shopify/Collection/1',
        handle: 'new-slug',
      };
      graphqlData({ collectionUpdate: { collection, userErrors: [] } });
      await expect(
        service.saveCollection(
          credentials,
          'new-slug',
          { title: 'C' },
          collection.id,
        ),
      ).resolves.toEqual(collection);
      expect(requests()).toEqual([
        expect.objectContaining({
          variables: {
            input: {
              id: collection.id,
              title: 'C',
              handle: 'new-slug',
              redirectNewHandle: true,
            },
          },
        }),
      ]);
    });

    it('re-creates a collection by handle when the stored one is gone', async () => {
      const collection = { id: 'gid://shopify/Collection/9', handle: 'c' };
      graphqlData({
        collectionUpdate: {
          collection: null,
          userErrors: [{ field: ['id'], message: 'Collection does not exist' }],
        },
      });
      graphqlData({ node: null });
      graphqlData({ collectionByHandle: null });
      graphqlData({ collectionCreate: { collection, userErrors: [] } });
      await expect(
        service.saveCollection(
          credentials,
          'c',
          { title: 'C' },
          'gid://shopify/Collection/1',
        ),
      ).resolves.toEqual(collection);
    });
  });

  describe('lists past the first page (D3)', () => {
    const page = (nodes: unknown[], endCursor: string | null) => ({
      nodes,
      pageInfo: { hasNextPage: endCursor !== null, endCursor },
    });

    it('follows cursors until the last page', async () => {
      const def = (n: number) => ({
        id: `d${n}`,
        type: `t${n}`,
        name: `T${n}`,
      });
      graphqlData({ metaobjectDefinitions: page([def(1), def(2)], 'c1') });
      graphqlData({ metaobjectDefinitions: page([def(3)], null) });

      const definitions = await service.getMetaobjectDefinitions(credentials);

      expect(definitions.map((d) => d.key)).toEqual(['t1', 't2', 't3']);
      expect(requests().map((r) => r.variables)).toEqual([
        { after: null },
        { after: 'c1' },
      ]);
    });

    it('finds a menu on a later page and stops there', async () => {
      const menu = (n: number) => ({
        id: `gid://shopify/Menu/${n}`,
        title: `M${n}`,
        handle: `m${n}`,
      });
      graphqlData({ menus: page([menu(1), menu(2)], 'c1') });
      graphqlData({ menus: page([menu(3)], 'c2') });
      graphqlData({ menu: { ...menu(3), items: [] } });

      await expect(
        service.findMenuByHandle(credentials, 'm3'),
      ).resolves.toEqual({
        ...menu(3),
        items: [],
      });
      // Two list pages and the detail query; the third list page is never read
      expect(sent).toHaveLength(3);
    });
  });

  it('leaves null field values out of a metaobject instead of sending "null" (D4)', async () => {
    graphqlData({
      metaobjectUpsert: {
        metaobject: { id: 'gid://shopify/Metaobject/1', handle: 'h' },
        userErrors: [],
      },
    });
    await service.upsertMetaobject(credentials, 'page', 'h', {
      fields: { title: 'T', image: null, alt: undefined },
      count: 0,
    });
    expect(
      (requests()[0].variables as { metaobject: { fields: unknown } })
        .metaobject.fields,
    ).toEqual([
      { key: 'count', value: '0' },
      { key: 'title', value: 'T' },
    ]);
  });

  describe('getMetaobjectCapabilities', () => {
    const definition = (publishable: boolean, urlHandle: string | null) => ({
      metaobjectDefinitionByType: {
        capabilities: {
          publishable: { enabled: publishable },
          onlineStore: {
            enabled: urlHandle !== null,
            data: urlHandle ? { urlHandle } : null,
          },
        },
      },
    });

    it('reads the page prefix and whether entries have a status', async () => {
      graphqlData(definition(true, 'repairs'));
      await expect(
        service.getMetaobjectCapabilities(credentials, 'repairs'),
      ).resolves.toEqual({ pagePrefix: 'repairs', publishable: true });
      graphqlData({ metaobjectDefinitionByType: null });
      await expect(
        service.getMetaobjectCapabilities(credentials, 'gone'),
      ).resolves.toEqual({ pagePrefix: null, publishable: false });
    });

    it('asks Shopify once a minute per type, not on every save', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      try {
        graphqlData(definition(false, 'repairs'));
        await service.getMetaobjectCapabilities(credentials, 'repairs');
        await expect(
          service.getMetaobjectPagePrefix(credentials, 'repairs'),
        ).resolves.toBe('repairs');
        expect(sent).toHaveLength(1);

        // The store turned publishable on: seen after the minute
        jest.advanceTimersByTime(60_001);
        graphqlData(definition(true, 'repairs'));
        await expect(
          service.getMetaobjectCapabilities(credentials, 'repairs'),
        ).resolves.toMatchObject({ publishable: true });
        expect(sent).toHaveLength(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not keep a failed read', async () => {
      replies.push(reply({ errors: [{ message: 'Access denied' }] }));
      await expect(
        service.getMetaobjectCapabilities(credentials, 'repairs'),
      ).rejects.toThrow();
      graphqlData(definition(true, null));
      await expect(
        service.getMetaobjectCapabilities(credentials, 'repairs'),
      ).resolves.toEqual({ pagePrefix: null, publishable: true });
    });
  });

  it('saves a status with the metaobject when given one', async () => {
    graphqlData({
      metaobjectUpsert: {
        metaobject: { id: 'gid://shopify/Metaobject/9', handle: 'h' },
        userErrors: [],
      },
    });
    await service.saveMetaobject(
      credentials,
      'repairs',
      'h',
      {},
      { publishable: { status: 'DRAFT' } },
      null,
    );
    expect(lastRequest().variables).toMatchObject({
      metaobject: { capabilities: { publishable: { status: 'DRAFT' } } },
    });
  });
});
