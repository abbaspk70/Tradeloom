import {
  ShopifyTemplatesApi,
  TEMPLATE_READ_CHUNK,
} from './shopify-templates.api';
import type { ShopifyGraphqlClient } from './shopify-graphql.client';

const credentials = { shop_domain: 'x.myshopify.com', access_token: 't' };

describe('ShopifyTemplatesApi.templateSuffixes', () => {
  it('reads metaobject and collection templates by GID, in chunks', async () => {
    const ids = Array.from(
      { length: TEMPLATE_READ_CHUNK + 4 },
      (_, i) => `gid://shopify/Metaobject/${i}`,
    );
    const graphql = jest.fn<
      Promise<unknown>,
      [unknown, string, { ids: string[] }]
    >((_c, _q, { ids: chunk }) =>
      Promise.resolve({
        nodes: chunk.map((id) => {
          const n = Number(id.split('/').pop());
          if (n === 0) {
            return {
              id,
              capabilities: { onlineStore: { templateSuffix: 'device' } },
            };
          }
          if (n === 1) {
            return {
              id,
              capabilities: { onlineStore: { templateSuffix: '' } },
            };
          }
          if (n === 2) return { id, capabilities: { onlineStore: null } };
          if (n === 3) return { id, templateSuffix: 'repairs' };
          if (n === 4) return null; // deleted in Shopify
          return { id, templateSuffix: null };
        }),
      }),
    );
    const api = new ShopifyTemplatesApi({
      graphql,
    } as unknown as ShopifyGraphqlClient);

    const result = await api.templateSuffixes(credentials, ids);

    expect(graphql.mock.calls.map(([, , v]) => v.ids.length)).toEqual([
      TEMPLATE_READ_CHUNK,
      4,
    ]);
    expect(result.get(ids[0])).toBe('device');
    expect(result.get(ids[1])).toBeNull(); // empty = the default template
    expect(result.has(ids[2])).toBe(true);
    expect(result.get(ids[2])).toBeUndefined(); // no store page
    expect(result.get(ids[3])).toBe('repairs');
    expect(result.has(ids[4])).toBe(false);
    expect(result.get(ids[5])).toBeNull();
    expect(result.size).toBe(ids.length - 1);
  });

  it('asks nothing for no entries', async () => {
    const graphql = jest.fn();
    const api = new ShopifyTemplatesApi({
      graphql,
    } as unknown as ShopifyGraphqlClient);
    expect((await api.templateSuffixes(credentials, [])).size).toBe(0);
    expect(graphql).not.toHaveBeenCalled();
  });
});
