import { Logger } from '@nestjs/common';
import type { ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

interface UserError {
  field: string[] | null;
  message: string;
}

const failed = (operation: string, errors: UserError[]) =>
  new Error(
    `Shopify ${operation} failed: ${errors.map((e) => e.message).join(', ')}`,
  );

/** URL redirects: an old address that should lead to a page that still exists. */
export class ShopifyRedirectsApi {
  private readonly logger = new Logger(ShopifyRedirectsApi.name);

  constructor(private readonly client: ShopifyGraphqlClient) {}

  /**
   * Redirects `path` to `target`. A path that already redirects is pointed at the new
   * target. Shopify follows a redirect only while nothing exists at the path, so a
   * page created there later is shown, not redirected.
   */
  async saveUrlRedirect(
    credentials: ShopifyCredentials,
    path: string,
    target: string,
  ): Promise<void> {
    const existing = await this.findUrlRedirect(credentials, path);
    if (existing?.target === target) return;

    if (existing) {
      const data = await this.client.graphql<{
        urlRedirectUpdate: { userErrors: UserError[] };
      }>(
        credentials,
        `mutation urlRedirectUpdate($id: ID!, $urlRedirect: UrlRedirectInput!) {
          urlRedirectUpdate(id: $id, urlRedirect: $urlRedirect) {
            userErrors { field message }
          }
        }`,
        { id: existing.id, urlRedirect: { target } },
      );
      if (data.urlRedirectUpdate.userErrors.length > 0) {
        throw failed('urlRedirectUpdate', data.urlRedirectUpdate.userErrors);
      }
    } else {
      const data = await this.client.graphql<{
        urlRedirectCreate: { userErrors: UserError[] };
      }>(
        credentials,
        `mutation urlRedirectCreate($urlRedirect: UrlRedirectInput!) {
          urlRedirectCreate(urlRedirect: $urlRedirect) {
            userErrors { field message }
          }
        }`,
        { urlRedirect: { path, target } },
      );
      if (data.urlRedirectCreate.userErrors.length > 0) {
        throw failed('urlRedirectCreate', data.urlRedirectCreate.userErrors);
      }
    }
    this.logger.log(`Redirected ${path} to ${target}`);
  }

  private async findUrlRedirect(
    credentials: ShopifyCredentials,
    path: string,
  ): Promise<{ id: string; target: string } | null> {
    const data = await this.client.graphql<{
      urlRedirects: { nodes: { id: string; path: string; target: string }[] };
    }>(
      credentials,
      `query urlRedirects($query: String!) {
        urlRedirects(first: 5, query: $query) { nodes { id path target } }
      }`,
      { query: `path:${JSON.stringify(path)}` },
    );
    // The search matches loosely; only the exact path counts
    return data.urlRedirects.nodes.find((node) => node.path === path) ?? null;
  }
}
