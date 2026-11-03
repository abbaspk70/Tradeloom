import { ShopifyRedirectsApi } from './shopify-redirects.api';
import type { ShopifyGraphqlClient } from './shopify-graphql.client';

const credentials = { shop_domain: 'x.myshopify.com', access_token: 't' };
const PATH = '/pages/repairs/a';

function setup(
  existing: { id: string; path: string; target: string }[],
  userErrors: unknown[] = [],
) {
  const graphql = jest.fn<Promise<unknown>, [unknown, string, unknown]>(
    (_c, query) =>
      Promise.resolve(
        query.includes('query urlRedirects')
          ? { urlRedirects: { nodes: existing } }
          : query.includes('urlRedirectUpdate')
            ? { urlRedirectUpdate: { userErrors } }
            : { urlRedirectCreate: { userErrors } },
      ),
  );
  const api = new ShopifyRedirectsApi({
    graphql,
  } as unknown as ShopifyGraphqlClient);
  const mutations = () =>
    graphql.mock.calls
      .filter(([, q]) => q.trim().startsWith('mutation'))
      .map(([, q, v]) => [q.trim().split('(')[0], v]);
  return { api, mutations };
}

describe('ShopifyRedirectsApi.saveUrlRedirect', () => {
  it('creates a redirect for a path without one', async () => {
    // A looser search match for another path is not the path's redirect
    const { api, mutations } = setup([
      { id: 'r9', path: '/pages/repairs/ab', target: '/x' },
    ]);
    await api.saveUrlRedirect(credentials, PATH, '/pages/categories/d');
    expect(mutations()).toEqual([
      [
        'mutation urlRedirectCreate',
        { urlRedirect: { path: PATH, target: '/pages/categories/d' } },
      ],
    ]);
  });

  it('points an existing redirect at the new target, and leaves a matching one', async () => {
    const moved = setup([{ id: 'r1', path: PATH, target: '/old' }]);
    await moved.api.saveUrlRedirect(credentials, PATH, '/new');
    expect(moved.mutations()).toEqual([
      [
        'mutation urlRedirectUpdate',
        { id: 'r1', urlRedirect: { target: '/new' } },
      ],
    ]);
    const same = setup([{ id: 'r1', path: PATH, target: '/new' }]);
    await same.api.saveUrlRedirect(credentials, PATH, '/new');
    expect(same.mutations()).toEqual([]);
  });

  it('throws Shopify’s user errors', async () => {
    const { api } = setup(
      [],
      [{ field: ['path'], message: 'Path is invalid' }],
    );
    await expect(api.saveUrlRedirect(credentials, PATH, '/x')).rejects.toThrow(
      'Shopify urlRedirectCreate failed: Path is invalid',
    );
  });
});
