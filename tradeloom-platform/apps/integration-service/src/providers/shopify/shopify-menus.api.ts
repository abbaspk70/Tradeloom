import { Logger } from '@nestjs/common';
import type { ShopifyMenu } from '@app/shared';
import type { Page, ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

/**
 * Input shape for Shopify menu item creation/update.
 */
export interface ShopifyMenuItemInput {
  title: string;
  type: 'METAOBJECT' | 'COLLECTION' | 'HTTP' | 'FRONTPAGE';
  resourceId?: string;
  url?: string;
  items?: ShopifyMenuItemInput[];
}

export type ShopifyMenuResult = ShopifyMenu;

export class ShopifyMenusApi {
  private readonly logger = new Logger(ShopifyMenusApi.name);

  constructor(private readonly client: ShopifyGraphqlClient) {}

  /**
   * Find an existing Shopify menu by handle.
   * Lists menus and filters by handle since the Shopify API requires ID for direct query.
   * Returns menu with nested items (up to 3 levels).
   */
  async findMenuByHandle(
    credentials: ShopifyCredentials,
    handle: string,
  ): Promise<ShopifyMenuResult | null> {
    // First, list menus (page by page, stopping at a match) to find the handle;
    // missing a menu past the first page would create a duplicate
    const listQuery = `
      query listMenus($after: String) {
        menus(first: 50, after: $after) {
          nodes {
            id
            title
            handle
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `;

    type MenuNode = { id: string; title: string; handle: string };
    const menus = await this.client.allPages<
      { menus: Page<MenuNode> },
      MenuNode
    >(
      credentials,
      listQuery,
      {},
      (data) => data.menus,
      (page) => page.some((menu) => menu.handle === handle),
    );
    const menuNode = menus.find((menu) => menu.handle === handle);

    if (!menuNode) return null;

    // Now fetch the full menu with items using its ID
    const detailQuery = `
      query menuById($id: ID!) {
        menu(id: $id) {
          id
          title
          handle
          items {
            id
            title
            type
            resourceId
            url
            items {
              id
              title
              type
              resourceId
              url
              items {
                id
                title
                type
                resourceId
                url
              }
            }
          }
        }
      }
    `;

    const detailData = await this.client.graphql<{
      menu: ShopifyMenuResult | null;
    }>(credentials, detailQuery, { id: menuNode.id });

    return detailData.menu ?? null;
  }

  /**
   * Create a new Shopify navigation menu.
   */
  async createMenu(
    credentials: ShopifyCredentials,
    title: string,
    handle: string,
    items: ShopifyMenuItemInput[],
  ): Promise<{ id: string; handle: string }> {
    const mutation = `
      mutation menuCreate($title: String!, $handle: String!, $items: [MenuItemCreateInput!]!) {
        menuCreate(title: $title, handle: $handle, items: $items) {
          menu {
            id
            handle
          }
          userErrors {
            field
            message
            code
          }
        }
      }
    `;

    const data = await this.client.graphql<{
      menuCreate: {
        menu: { id: string; handle: string } | null;
        userErrors: Array<{ field: string[]; message: string; code: string }>;
      };
    }>(credentials, mutation, { title, handle, items });

    if (data.menuCreate.userErrors.length > 0) {
      const errors = data.menuCreate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Shopify menuCreate failed: ${errors}`);
    }

    if (!data.menuCreate.menu) {
      throw new Error('Shopify menuCreate returned no menu');
    }

    this.logger.log(
      `Created Shopify menu: ${data.menuCreate.menu.id} (handle: ${handle})`,
    );
    return data.menuCreate.menu;
  }

  /**
   * Update an existing Shopify navigation menu (full tree replacement).
   */
  async updateMenu(
    credentials: ShopifyCredentials,
    menuId: string,
    title: string,
    items: ShopifyMenuItemInput[],
  ): Promise<{ id: string; handle: string }> {
    const mutation = `
      mutation menuUpdate($id: ID!, $title: String!, $items: [MenuItemUpdateInput!]!) {
        menuUpdate(id: $id, title: $title, items: $items) {
          menu {
            id
            handle
          }
          userErrors {
            field
            message
            code
          }
        }
      }
    `;

    const data = await this.client.graphql<{
      menuUpdate: {
        menu: { id: string; handle: string } | null;
        userErrors: Array<{ field: string[]; message: string; code: string }>;
      };
    }>(credentials, mutation, { id: menuId, title, items });

    if (data.menuUpdate.userErrors.length > 0) {
      const errors = data.menuUpdate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Shopify menuUpdate failed: ${errors}`);
    }

    if (!data.menuUpdate.menu) {
      throw new Error('Shopify menuUpdate returned no menu');
    }

    this.logger.log(`Updated Shopify menu: ${data.menuUpdate.menu.id}`);
    return data.menuUpdate.menu;
  }
}
