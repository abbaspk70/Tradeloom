import type { ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

// Entries read per request (Shopify's nodes() takes up to 250 ids)
export const TEMPLATE_READ_CHUNK = 100;

interface TemplateNode {
  id?: string;
  // A metaobject; onlineStore is null for a type without store pages
  capabilities?: { onlineStore: { templateSuffix: string | null } | null };
  // A collection
  templateSuffix?: string | null;
}

/**
 * The template suffix a store entry has now: `null` for the default template,
 * `undefined` when it has no store page (a metaobject type without online store).
 */
export type StoreTemplate = string | null | undefined;

export class ShopifyTemplatesApi {
  constructor(private readonly client: ShopifyGraphqlClient) {}

  /**
   * The templates of the given metaobjects and collections, by GID. An entry missing
   * from the result no longer exists in Shopify.
   */
  async templateSuffixes(
    credentials: ShopifyCredentials,
    ids: string[],
  ): Promise<Map<string, StoreTemplate>> {
    const result = new Map<string, StoreTemplate>();
    for (let start = 0; start < ids.length; start += TEMPLATE_READ_CHUNK) {
      const data = await this.client.graphql<{
        nodes: (TemplateNode | null)[];
      }>(
        credentials,
        `query templateSuffixes($ids: [ID!]!) {
          nodes(ids: $ids) {
            ... on Metaobject { id capabilities { onlineStore { templateSuffix } } }
            ... on Collection { id templateSuffix }
          }
        }`,
        { ids: ids.slice(start, start + TEMPLATE_READ_CHUNK) },
      );
      for (const node of data.nodes) {
        if (node?.id) result.set(node.id, templateOf(node));
      }
    }
    return result;
  }
}

function templateOf(node: TemplateNode): StoreTemplate {
  const suffix = node.capabilities
    ? node.capabilities.onlineStore
      ? node.capabilities.onlineStore.templateSuffix
      : undefined
    : node.templateSuffix;
  // Shopify answers the default template as null or as an empty string
  return suffix === '' ? null : suffix;
}
