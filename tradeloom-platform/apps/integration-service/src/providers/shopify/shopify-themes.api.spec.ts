import { ShopifyThemesApi } from './shopify-themes.api';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

const credentials = { shop_domain: 'x.myshopify.com', access_token: 't' };

// The real paging of ShopifyGraphqlClient over a stubbed graphql()
const apiAnswering = (pages: unknown[]) => {
  const client = new ShopifyGraphqlClient();
  const graphql = jest
    .spyOn(client, 'graphql')
    .mockImplementation(() => Promise.resolve(pages.shift()));
  return { api: new ShopifyThemesApi(client), graphql };
};

const page = (filenames: string[], endCursor: string | null) => ({
  themes: {
    nodes: [
      {
        name: 'Dawn',
        files: {
          nodes: filenames.map((filename) => ({ filename })),
          pageInfo: { hasNextPage: endCursor !== null, endCursor },
        },
      },
    ],
  },
});

describe('ShopifyThemesApi.publishedThemeTemplates', () => {
  it("reads every page of the published theme's template files, once each", async () => {
    const { api, graphql } = apiAnswering([
      page(
        [
          'templates/metaobject/entities.device.json',
          'templates/collection.json',
        ],
        'c1',
      ),
      page(['templates/metaobject/entities.device.json'], null),
    ]);
    expect(await api.publishedThemeTemplates(credentials)).toEqual({
      themeName: 'Dawn',
      filenames: [
        'templates/metaobject/entities.device.json',
        'templates/collection.json',
      ],
    });
    expect(graphql).toHaveBeenCalledTimes(2);
    expect(graphql.mock.calls[0][1]).toContain('roles: [MAIN]');
  });

  it('answers null when the shop has no published theme', async () => {
    const { api } = apiAnswering([{ themes: { nodes: [] } }]);
    expect(await api.publishedThemeTemplates(credentials)).toBeNull();
  });
});
