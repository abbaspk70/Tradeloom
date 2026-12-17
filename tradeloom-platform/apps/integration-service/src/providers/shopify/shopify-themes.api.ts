import type { Page, ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

/** The published theme and the paths of its template files */
export interface PublishedThemeTemplates {
  themeName: string;
  filenames: string[];
}

interface ThemeTemplatesData {
  themes: {
    nodes: { name: string; files: Page<{ filename: string }> | null }[];
  };
}

const NO_FILES: Page<{ filename: string }> = {
  nodes: [],
  pageInfo: { hasNextPage: false, endCursor: null },
};

export class ShopifyThemesApi {
  constructor(private readonly client: ShopifyGraphqlClient) {}

  /**
   * The template files of the shop's published theme (role MAIN); null when it has
   * none. Needs the app's `read_themes` scope.
   */
  async publishedThemeTemplates(
    credentials: ShopifyCredentials,
  ): Promise<PublishedThemeTemplates | null> {
    let themeName: string | null = null;
    const files = await this.client.allPages<
      ThemeTemplatesData,
      { filename: string }
    >(
      credentials,
      `query themeTemplates($after: String) {
        themes(first: 1, roles: [MAIN]) {
          nodes {
            name
            files(first: 250, after: $after, filenames: ["templates/*", "templates/metaobject/*"]) {
              nodes { filename }
              pageInfo { hasNextPage endCursor }
            }
          }
        }
      }`,
      {},
      (data) => {
        const theme = data.themes.nodes[0];
        if (!theme) return NO_FILES;
        themeName = theme.name;
        return theme.files ?? NO_FILES;
      },
    );
    if (themeName === null) return null;
    return {
      themeName,
      filenames: [...new Set(files.map((file) => file.filename))],
    };
  }
}
