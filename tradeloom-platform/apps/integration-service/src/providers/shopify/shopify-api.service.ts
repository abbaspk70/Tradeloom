import { Injectable, Logger } from '@nestjs/common';
import { getErrorMessage } from '@app/shared';
import { FieldDefinition, TargetSubtypeDefinition } from '../base.adapter';
import type { ShopifyMenu, ShopifySalesChannel } from '@app/shared';
import { downloadPublicUrl } from '../safe-download';
import { normalizeShopDomain } from './shop-domain';

// A hung connection must not hold a sync worker forever
const REQUEST_TIMEOUT_MS = 30_000;
// Shopify's own limit for image files
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
// Upper bound for following list cursors (100 per page → 5,000 items)
const MAX_PAGES = 50;

// One page of a Shopify connection
interface Page<T> {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}
interface MetaobjectDefinitionNode {
  id: string;
  type: string;
  name: string;
  description?: string;
}
interface MetafieldDefinitionNode {
  name: string;
  namespace: string;
  key: string;
  description?: string;
  type: { name: string };
}

export interface ShopifyCredentials {
  shop_domain: string;
  access_token: string;
  // Sales channel configuration (stored in connection credentials JSON)
  sales_channel_ids?: string[]; // Publication GIDs to publish collections to
  auto_publish_collections?: boolean; // Auto-publish after sync (default: true)
}

/**
 * Shopify Sales Channel / Publication
 */

export interface MetaobjectDefinitionField {
  key: string;
  name: string;
  type: {
    name: string;
  };
  required: boolean;
  description?: string;
}

export interface MetaobjectDefinition {
  id: string;
  type: string;
  name: string;
  description?: string;
  fieldDefinitions: MetaobjectDefinitionField[];
}

/**
 * Simple token bucket rate limiter
 */
class RateLimiter {
  private tokens: number;
  private lastRefill: number;

  constructor(
    private readonly maxTokens: number,
    private readonly refillRate: number, // tokens per second
  ) {
    this.tokens = maxTokens;
    this.lastRefill = Date.now();
  }

  private refill(): void {
    const now = Date.now();
    const timePassed = (now - this.lastRefill) / 1000; // seconds
    const tokensToAdd = timePassed * this.refillRate;

    this.tokens = Math.min(this.maxTokens, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }

  async waitForToken(): Promise<void> {
    this.refill();

    if (this.tokens >= 1) {
      this.tokens -= 1;
      return;
    }

    // Calculate wait time
    const tokensNeeded = 1 - this.tokens;
    const waitTime = (tokensNeeded / this.refillRate) * 1000; // milliseconds

    await new Promise((resolve) => setTimeout(resolve, waitTime));
    this.tokens = 0; // Use the token that was just refilled
  }
}

/**
 * Metaobject field values as Shopify expects them: [{ key, value }] with string
 * values. Transformers that map to "fields.x" produce a nested { fields: {...} },
 * which is flattened into the direct fields. null/undefined values are left out
 * (the field keeps its value in Shopify): sending JSON.stringify(null) would
 * store the text "null" or fail the whole metaobject (e.g. after a failed image
 * upload).
 */
export function toMetaobjectFields(
  fields: Record<string, unknown>,
): Array<{ key: string; value: string }> {
  const { fields: nested, ...direct } = fields;
  const flat =
    typeof nested === 'object' && nested !== null
      ? { ...direct, ...(nested as Record<string, unknown>) }
      : fields;
  return Object.entries(flat)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => ({
      key,
      value: typeof value === 'string' ? value : JSON.stringify(value),
    }));
}

/**
 * ShopifyApiService
 *
 * Handles Shopify GraphQL API calls for dynamic data fetching.
 * Used for fetching metaobject definitions and other dynamic content.
 * Includes rate limiting to prevent hitting Shopify API limits.
 */
// Body of a Shopify GraphQL response
interface GraphqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

@Injectable()
export class ShopifyApiService {
  private readonly logger = new Logger(ShopifyApiService.name);

  // Rate limiter: Shopify GraphQL allows ~50 cost points per second
  // Being conservative with 2 requests per second to stay well under limits
  // Configurable via environment variables
  private readonly rateLimiter = new RateLimiter(
    parseInt(process.env.SHOPIFY_RATE_LIMIT_MAX_TOKENS || '10'),
    parseInt(process.env.SHOPIFY_RATE_LIMIT_REFILL_RATE || '2'),
  );

  /**
   * Execute a GraphQL query against the Shopify Admin API with retry logic
   * Includes rate limiting to prevent hitting Shopify API limits
   */
  async graphql<T>(
    credentials: ShopifyCredentials,
    query: string,
    variables?: Record<string, unknown>,
    retryCount = 0,
  ): Promise<T> {
    const maxRetries = 3;

    // Wait for rate limiter
    await this.rateLimiter.waitForToken();

    // Connections are validated on write; this also covers older stored values
    const shopDomain = normalizeShopDomain(credentials.shop_domain);
    if (!shopDomain) {
      throw new Error(
        `Invalid Shopify shop domain '${credentials.shop_domain}': expected <store>.myshopify.com`,
      );
    }

    const url = `https://${shopDomain}/admin/api/2024-01/graphql.json`;
    this.logger.debug(`Shopify GraphQL URL: ${url}`);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': credentials.access_token,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      // Handle rate limiting with retry
      if (response.status === 429) {
        if (retryCount < maxRetries) {
          const retryAfter = response.headers.get('Retry-After');
          const waitTime = retryAfter
            ? parseInt(retryAfter) * 1000
            : Math.pow(2, retryCount) * 1000;

          this.logger.warn(
            `Rate limited by Shopify. Retrying after ${waitTime}ms (attempt ${retryCount + 1}/${maxRetries})`,
          );
          await new Promise((resolve) => setTimeout(resolve, waitTime));

          return this.graphql<T>(credentials, query, variables, retryCount + 1);
        } else {
          throw new Error(
            `Shopify API rate limit exceeded after ${maxRetries} retries`,
          );
        }
      }

      if (!response.ok) {
        const text = await response.text();
        this.logger.error(`Shopify API error: ${response.status} - ${text}`);
        throw new Error(`Shopify API error: ${response.status}`);
      }

      const result = (await response.json()) as GraphqlResponse<T>;

      // Check for throttling errors in GraphQL response
      if (result.errors && result.errors.length > 0) {
        const errorMessage = result.errors.map((e) => e.message).join(', ');

        // Shopify answers a throttled query with message "Throttled" and code
        // THROTTLED; the old check ('throttled' / 'THROTTLED') matched neither
        if (
          result.errors.some(
            (e) =>
              e.extensions?.code === 'THROTTLED' ||
              e.message.toLowerCase().includes('throttled'),
          )
        ) {
          if (retryCount < maxRetries) {
            const waitTime = Math.pow(2, retryCount) * 1000;
            this.logger.warn(
              `Throttled by Shopify GraphQL. Retrying after ${waitTime}ms (attempt ${retryCount + 1}/${maxRetries})`,
            );
            await new Promise((resolve) => setTimeout(resolve, waitTime));

            return this.graphql<T>(
              credentials,
              query,
              variables,
              retryCount + 1,
            );
          }
        }

        this.logger.error(`Shopify GraphQL errors: ${errorMessage}`);
        throw new Error(`Shopify GraphQL error: ${errorMessage}`);
      }

      return result.data as T;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new Error(
          `Shopify request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`,
        );
      }
      // Retry on network errors
      if (retryCount < maxRetries && error instanceof TypeError) {
        const waitTime = Math.pow(2, retryCount) * 1000;
        this.logger.warn(
          `Network error. Retrying after ${waitTime}ms (attempt ${retryCount + 1}/${maxRetries})`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitTime));

        return this.graphql<T>(credentials, query, variables, retryCount + 1);
      }

      throw error;
    }
  }

  /**
   * Every node of a paginated connection, following pageInfo cursors (the query
   * takes `$after: String`). `stop` ends early once a page has what the caller
   * needs; MAX_PAGES guards against a cursor that never ends.
   */
  private async allPages<TData, TNode>(
    credentials: ShopifyCredentials,
    query: string,
    variables: Record<string, unknown>,
    connection: (data: TData) => Page<TNode>,
    stop: (page: TNode[]) => boolean = () => false,
  ): Promise<TNode[]> {
    const nodes: TNode[] = [];
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await this.graphql<TData>(credentials, query, {
        ...variables,
        after,
      });
      const { nodes: pageNodes, pageInfo } = connection(data);
      nodes.push(...pageNodes);
      if (!pageInfo.hasNextPage || !pageInfo.endCursor || stop(pageNodes)) {
        return nodes;
      }
      after = pageInfo.endCursor;
    }
    this.logger.warn(`Stopped paging after ${MAX_PAGES} pages`);
    return nodes;
  }

  /**
   * Fetch all metaobject definitions (types) from the store
   */
  async getMetaobjectDefinitions(
    credentials: ShopifyCredentials,
  ): Promise<TargetSubtypeDefinition[]> {
    const query = `
      query metaobjectDefinitions($after: String) {
        metaobjectDefinitions(first: 100, after: $after) {
          nodes {
            id
            type
            name
            description
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `;

    const definitions = await this.allPages<
      { metaobjectDefinitions: Page<MetaobjectDefinitionNode> },
      MetaobjectDefinitionNode
    >(credentials, query, {}, (data) => data.metaobjectDefinitions);

    return definitions.map((def) => ({
      key: def.type,
      label: def.name,
      description: def.description,
    }));
  }

  /**
   * Fetch field definitions for a specific metaobject type
   */
  async getMetaobjectFieldDefinitions(
    credentials: ShopifyCredentials,
    metaobjectType: string,
  ): Promise<FieldDefinition[]> {
    const query = `
      query($type: String!) {
        metaobjectDefinitionByType(type: $type) {
          fieldDefinitions {
            key
            name
            description
            required
            type {
              name
            }
          }
        }
      }
    `;

    const data = await this.graphql<{
      metaobjectDefinitionByType: {
        fieldDefinitions: MetaobjectDefinitionField[];
      } | null;
    }>(credentials, query, { type: metaobjectType });

    if (!data.metaobjectDefinitionByType) {
      return [];
    }

    return data.metaobjectDefinitionByType.fieldDefinitions.map((field) => ({
      key: `fields.${field.key}`,
      label: field.name,
      type: this.mapShopifyFieldType(field.type.name),
      required: field.required,
      description: field.description,
    }));
  }

  /**
   * Fetch metafield definitions for a resource type (e.g., COLLECTION, PRODUCT)
   */
  async getMetafieldDefinitions(
    credentials: ShopifyCredentials,
    ownerType: string,
  ): Promise<FieldDefinition[]> {
    const query = `
      query MetafieldDefinitions($ownerType: MetafieldOwnerType!, $after: String) {
        metafieldDefinitions(ownerType: $ownerType, first: 100, after: $after) {
          nodes {
            name
            namespace
            key
            description
            type {
              name
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `;

    const definitions = await this.allPages<
      { metafieldDefinitions: Page<MetafieldDefinitionNode> },
      MetafieldDefinitionNode
    >(credentials, query, { ownerType }, (data) => data.metafieldDefinitions);

    return definitions.map((field) => ({
      key: `metafields.${field.namespace}.${field.key}`,
      label: field.name,
      type: this.mapShopifyFieldType(field.type.name),
      required: false,
      description: field.description || `Namespace: ${field.namespace}`,
    }));
  }

  /**
   * Map Shopify field types to our internal field types
   */
  private mapShopifyFieldType(shopifyType: string): FieldDefinition['type'] {
    const typeMap: Record<string, FieldDefinition['type']> = {
      single_line_text_field: 'string',
      multi_line_text_field: 'string',
      rich_text_field: 'html',
      number_integer: 'number',
      number_decimal: 'number',
      boolean: 'boolean',
      date: 'date',
      date_time: 'date',
      json: 'json',
      url: 'string',
      file_reference: 'image',
      product_reference: 'string',
      collection_reference: 'string',
      metaobject_reference: 'string',
    };
    return typeMap[shopifyType] || 'string';
  }

  /**
   * Create a metaobject in Shopify
   */
  async createMetaobject(
    credentials: ShopifyCredentials,
    metaobjectType: string,
    handle: string,
    fields: Record<string, unknown>,
  ): Promise<{ id: string; handle: string }> {
    const mutation = `
      mutation metaobjectCreate($metaobject: MetaobjectCreateInput!) {
        metaobjectCreate(metaobject: $metaobject) {
          metaobject {
            id
            handle
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const fieldArray = toMetaobjectFields(fields);

    const variables = {
      metaobject: {
        type: metaobjectType,
        handle,
        fields: fieldArray,
      },
    };

    const data = await this.graphql<{
      metaobjectCreate: {
        metaobject: { id: string; handle: string } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, variables);

    if (data.metaobjectCreate.userErrors.length > 0) {
      const errors = data.metaobjectCreate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to create metaobject: ${errors}`);
    }

    if (!data.metaobjectCreate.metaobject) {
      throw new Error('Failed to create metaobject: no metaobject returned');
    }

    this.logger.log(
      `Created metaobject ${metaobjectType}/${handle}: ${data.metaobjectCreate.metaobject.id}`,
    );
    return data.metaobjectCreate.metaobject;
  }

  /**
   * Update a metaobject in Shopify by its ID
   */
  async updateMetaobject(
    credentials: ShopifyCredentials,
    metaobjectId: string,
    fields: Record<string, unknown>,
    // Only saveMetaobject renames; Stage 2 updates fields alone
    options: {
      handle?: string;
      capabilities?: { onlineStore?: { templateSuffix?: string } };
    } = {},
  ): Promise<{ id: string; handle: string }> {
    const mutation = `
      mutation metaobjectUpdate($id: ID!, $metaobject: MetaobjectUpdateInput!) {
        metaobjectUpdate(id: $id, metaobject: $metaobject) {
          metaobject {
            id
            handle
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const fieldArray = toMetaobjectFields(fields);

    const variables = {
      id: metaobjectId,
      metaobject: {
        ...(options.handle && { handle: options.handle }),
        fields: fieldArray,
        ...(options.capabilities && { capabilities: options.capabilities }),
      },
    };

    const data = await this.graphql<{
      metaobjectUpdate: {
        metaobject: { id: string; handle: string } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, variables);

    if (data.metaobjectUpdate.userErrors.length > 0) {
      const errors = data.metaobjectUpdate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to update metaobject: ${errors}`);
    }

    if (!data.metaobjectUpdate.metaobject) {
      throw new Error('Failed to update metaobject: no metaobject returned');
    }

    this.logger.log(`Updated metaobject ${metaobjectId}`);
    return data.metaobjectUpdate.metaobject;
  }

  /**
   * Delete a metaobject in Shopify by its ID
   */
  async deleteMetaobject(
    credentials: ShopifyCredentials,
    metaobjectId: string,
  ): Promise<void> {
    const mutation = `
      mutation metaobjectDelete($id: ID!) {
        metaobjectDelete(id: $id) {
          deletedId
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.graphql<{
      metaobjectDelete: {
        deletedId: string | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, { id: metaobjectId });

    if (data.metaobjectDelete.userErrors.length > 0) {
      const errors = data.metaobjectDelete.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to delete metaobject: ${errors}`);
    }

    this.logger.log(`Deleted metaobject ${metaobjectId}`);
  }

  /**
   * Upsert a metaobject - create or update based on handle
   * @param credentials - Shopify API credentials
   * @param metaobjectType - The metaobject type handle (e.g., 'device', 'brand')
   * @param handle - The unique handle for this metaobject instance
   * @param fields - The field values to set on the metaobject
   * @param capabilities - Optional capabilities configuration (e.g., templateSuffix for online store)
   */
  async upsertMetaobject(
    credentials: ShopifyCredentials,
    metaobjectType: string,
    handle: string,
    fields: Record<string, unknown>,
    capabilities?: {
      onlineStore?: {
        templateSuffix?: string;
      };
    },
  ): Promise<{ id: string; handle: string }> {
    const mutation = `
      mutation metaobjectUpsert($handle: MetaobjectHandleInput!, $metaobject: MetaobjectUpsertInput!) {
        metaobjectUpsert(handle: $handle, metaobject: $metaobject) {
          metaobject {
            id
            handle
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const fieldArray = toMetaobjectFields(fields);

    // Build the metaobject input
    const metaobjectInput: {
      fields: Array<{ key: string; value: string }>;
      capabilities?: {
        onlineStore?: {
          templateSuffix?: string;
        };
      };
    } = {
      fields: fieldArray,
    };

    // Add capabilities if provided (e.g., templateSuffix for online store rendering)
    if (capabilities) {
      metaobjectInput.capabilities = capabilities;
    }

    const variables = {
      handle: {
        type: metaobjectType,
        handle,
      },
      metaobject: metaobjectInput,
    };

    const data = await this.graphql<{
      metaobjectUpsert: {
        metaobject: { id: string; handle: string } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, variables);

    if (data.metaobjectUpsert.userErrors.length > 0) {
      const errors = data.metaobjectUpsert.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to upsert metaobject: ${errors}`);
    }

    if (!data.metaobjectUpsert.metaobject) {
      throw new Error('Failed to upsert metaobject: no metaobject returned');
    }

    this.logger.log(
      `Upserted metaobject ${metaobjectType}/${handle}: ${data.metaobjectUpsert.metaobject.id}`,
    );
    return data.metaobjectUpsert.metaobject;
  }

  /**
   * Create or update a synced metaobject. With the id stored from an earlier sync
   * it updates that metaobject, handle included: matching by handle alone would
   * create a second metaobject when the slug is renamed and leave the old one
   * live in the store. Falls back to the handle only when the stored metaobject
   * no longer exists in Shopify; any other update failure (e.g. the new handle
   * is taken) is thrown rather than written over another metaobject.
   */
  async saveMetaobject(
    credentials: ShopifyCredentials,
    metaobjectType: string,
    handle: string,
    fields: Record<string, unknown>,
    capabilities: { onlineStore?: { templateSuffix?: string } } | undefined,
    existingId: string | null,
  ): Promise<{ id: string; handle: string }> {
    if (existingId) {
      try {
        return await this.updateMetaobject(credentials, existingId, fields, {
          handle: handle || undefined,
          capabilities,
        });
      } catch (error) {
        if (await this.nodeExists(credentials, existingId)) throw error;
        this.logger.warn(
          `Metaobject ${existingId} no longer exists in Shopify; saving by handle ${handle}`,
        );
      }
    }
    return this.upsertMetaobject(
      credentials,
      metaobjectType,
      handle,
      fields,
      capabilities,
    );
  }

  /**
   * Create or update a synced collection; same rules as saveMetaobject (update the
   * stored collection, handle included, and fall back to the handle only when it
   * no longer exists).
   */
  async saveCollection(
    credentials: ShopifyCredentials,
    handle: string,
    input: Parameters<ShopifyApiService['upsertCollection']>[2],
    existingId: string | null,
  ): Promise<{ id: string; handle: string }> {
    if (existingId) {
      try {
        return await this.updateCollection(credentials, existingId, {
          ...input,
          ...(handle && { handle }),
        });
      } catch (error) {
        if (await this.nodeExists(credentials, existingId)) throw error;
        this.logger.warn(
          `Collection ${existingId} no longer exists in Shopify; saving by handle ${handle}`,
        );
      }
    }
    return this.upsertCollection(credentials, handle, input);
  }

  // Whether a Shopify object (metaobject, collection, ...) still exists by its GID
  private async nodeExists(
    credentials: ShopifyCredentials,
    id: string,
  ): Promise<boolean> {
    const data = await this.graphql<{ node: { id: string } | null }>(
      credentials,
      `query nodeExists($id: ID!) { node(id: $id) { id } }`,
      { id },
    );
    return data.node !== null;
  }

  /**
   * Find a collection by handle
   */
  async findCollectionByHandle(
    credentials: ShopifyCredentials,
    handle: string,
  ): Promise<{ id: string; handle: string } | null> {
    const query = `
      query collectionByHandle($handle: String!) {
        collectionByHandle(handle: $handle) {
          id
          handle
        }
      }
    `;

    const data = await this.graphql<{
      collectionByHandle: { id: string; handle: string } | null;
    }>(credentials, query, { handle });

    return data.collectionByHandle;
  }

  /**
   * Create a collection in Shopify
   */
  async createCollection(
    credentials: ShopifyCredentials,
    input: {
      title: string;
      handle?: string;
      descriptionHtml?: string;
      templateSuffix?: string;
      seo?: { title?: string; description?: string };
      image?: { src?: string; altText?: string };
      ruleSet?: {
        appliedDisjunctively: boolean;
        rules: Array<{
          column: string;
          relation: string;
          condition: string;
        }>;
      };
      metafields?: Array<{
        namespace: string;
        key: string;
        type: string;
        value: string;
      }>;
    },
  ): Promise<{ id: string; handle: string }> {
    const mutation = `
      mutation collectionCreate($input: CollectionInput!) {
        collectionCreate(input: $input) {
          collection {
            id
            handle
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.graphql<{
      collectionCreate: {
        collection: { id: string; handle: string } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, { input });

    if (data.collectionCreate.userErrors.length > 0) {
      const errors = data.collectionCreate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to create collection: ${errors}`);
    }

    if (!data.collectionCreate.collection) {
      throw new Error('Failed to create collection: no collection returned');
    }

    this.logger.log(
      `Created collection ${input.title}: ${data.collectionCreate.collection.id}`,
    );
    return data.collectionCreate.collection;
  }

  /**
   * Update a collection in Shopify
   */
  async updateCollection(
    credentials: ShopifyCredentials,
    id: string,
    input: {
      title?: string;
      handle?: string;
      descriptionHtml?: string;
      templateSuffix?: string;
      seo?: { title?: string; description?: string };
      image?: { src?: string; altText?: string };
      ruleSet?: {
        appliedDisjunctively: boolean;
        rules: Array<{
          column: string;
          relation: string;
          condition: string;
        }>;
      };
      metafields?: Array<{
        namespace: string;
        key: string;
        type: string;
        value: string;
      }>;
    },
  ): Promise<{ id: string; handle: string }> {
    const mutation = `
      mutation collectionUpdate($input: CollectionInput!) {
        collectionUpdate(input: $input) {
          collection {
            id
            handle
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.graphql<{
      collectionUpdate: {
        collection: { id: string; handle: string } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, { input: { id, ...input } });

    if (data.collectionUpdate.userErrors.length > 0) {
      const errors = data.collectionUpdate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to update collection: ${errors}`);
    }

    if (!data.collectionUpdate.collection) {
      throw new Error('Failed to update collection: no collection returned');
    }

    this.logger.log(`Updated collection ${id}`);
    return data.collectionUpdate.collection;
  }

  /**
   * Upsert a collection - create or update based on handle
   */
  async upsertCollection(
    credentials: ShopifyCredentials,
    handle: string,
    input: {
      title: string;
      descriptionHtml?: string;
      templateSuffix?: string;
      seo?: { title?: string; description?: string };
      image?: { src?: string; altText?: string };
      ruleSet?: {
        appliedDisjunctively: boolean;
        rules: Array<{
          column: string;
          relation: string;
          condition: string;
        }>;
      };
      metafields?: Array<{
        namespace: string;
        key: string;
        type: string;
        value: string;
      }>;
    },
  ): Promise<{ id: string; handle: string }> {
    // Check if collection exists by handle
    const existing = await this.findCollectionByHandle(credentials, handle);

    if (existing) {
      // Update existing collection
      return this.updateCollection(credentials, existing.id, {
        ...input,
        handle,
      });
    } else {
      // Create new collection
      return this.createCollection(credentials, {
        ...input,
        handle,
      });
    }
  }

  /**
   * Delete a collection in Shopify
   */
  async deleteCollection(
    credentials: ShopifyCredentials,
    collectionId: string,
  ): Promise<void> {
    const mutation = `
      mutation collectionDelete($input: CollectionDeleteInput!) {
        collectionDelete(input: $input) {
          deletedCollectionId
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.graphql<{
      collectionDelete: {
        deletedCollectionId: string | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, { input: { id: collectionId } });

    if (data.collectionDelete.userErrors.length > 0) {
      const errors = data.collectionDelete.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to delete collection: ${errors}`);
    }

    this.logger.log(`Deleted collection ${collectionId}`);
  }

  /**
   * Delete a product from Shopify
   * @param credentials - Shopify API credentials
   * @param productId - The Shopify product GID to delete
   */
  async deleteProduct(
    credentials: ShopifyCredentials,
    productId: string,
  ): Promise<void> {
    const mutation = `
      mutation productDelete($input: ProductDeleteInput!) {
        productDelete(input: $input) {
          deletedProductId
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.graphql<{
      productDelete: {
        deletedProductId: string | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, { input: { id: productId } });

    if (data.productDelete.userErrors.length > 0) {
      const errors = data.productDelete.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to delete product: ${errors}`);
    }

    this.logger.log(`Deleted product ${productId}`);
  }

  /**
   * Upload an image from URL to Shopify and get its GID
   * This uses Shopify's staged upload flow:
   * 1. Create staged upload
   * 2. Upload file to staged URL
   * 3. Create file record
   */
  async uploadImageFromUrl(
    credentials: ShopifyCredentials,
    imageUrl: string,
    filename?: string,
  ): Promise<{ id: string; url: string }> {
    // Step 1: Download the image. The URL comes from user data, so it must not
    // reach internal addresses, and size and time are capped.
    const image = await downloadPublicUrl(imageUrl, {
      maxBytes: MAX_IMAGE_BYTES,
      timeoutMs: REQUEST_TIMEOUT_MS,
    });
    if (!image.contentType.startsWith('image/')) {
      throw new Error(
        `${imageUrl} did not return an image (${image.contentType || 'no content type'})`,
      );
    }

    // Step 2: Create a staged upload for it and upload the bytes
    const stagedUpload = await this.createStagedUpload(
      credentials,
      filename || 'image.jpg',
      image.contentType,
    );
    const uploadResponse = await fetch(stagedUpload.url, {
      method: 'PUT',
      headers: stagedUpload.parameters
        .filter((p) => p.name !== 'key') // key is already in the URL
        .reduce((acc, p) => ({ ...acc, [p.name]: p.value }), {}),
      body: new Uint8Array(image.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!uploadResponse.ok) {
      throw new Error(
        `Failed to upload image to staged URL: ${uploadResponse.status}`,
      );
    }

    // Step 3: Create file record in Shopify
    return this.createFileFromStagedUpload(
      credentials,
      stagedUpload.resourceUrl,
    );
  }

  /**
   * Create a staged upload for a file
   */
  private async createStagedUpload(
    credentials: ShopifyCredentials,
    filename: string,
    mimeType: string,
  ): Promise<{
    url: string;
    resourceUrl: string;
    parameters: Array<{ name: string; value: string }>;
  }> {
    const mutation = `
      mutation stagedUploadsCreate($input: [StagedUploadInput!]!) {
        stagedUploadsCreate(input: $input) {
          stagedTargets {
            url
            resourceUrl
            parameters {
              name
              value
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.graphql<{
      stagedUploadsCreate: {
        stagedTargets: Array<{
          url: string;
          resourceUrl: string;
          parameters: Array<{ name: string; value: string }>;
        }>;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, {
      input: [
        {
          filename,
          mimeType,
          resource: 'FILE',
          httpMethod: 'PUT',
        },
      ],
    });

    if (data.stagedUploadsCreate.userErrors.length > 0) {
      const errors = data.stagedUploadsCreate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to create staged upload: ${errors}`);
    }

    if (
      !data.stagedUploadsCreate.stagedTargets ||
      data.stagedUploadsCreate.stagedTargets.length === 0
    ) {
      throw new Error('No staged upload target returned');
    }

    this.logger.log(`Created staged upload for ${filename}`);
    return data.stagedUploadsCreate.stagedTargets[0];
  }

  /**
   * Create a file record from a staged upload
   */
  private async createFileFromStagedUpload(
    credentials: ShopifyCredentials,
    resourceUrl: string,
  ): Promise<{ id: string; url: string }> {
    const mutation = `
      mutation fileCreate($files: [FileCreateInput!]!) {
        fileCreate(files: $files) {
          files {
            ... on MediaImage {
              id
              image {
                url
              }
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.graphql<{
      fileCreate: {
        files: Array<{
          id: string;
          image?: {
            url: string;
          };
        }>;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, {
      files: [
        {
          alt: '',
          contentType: 'IMAGE',
          originalSource: resourceUrl,
        },
      ],
    });

    if (data.fileCreate.userErrors.length > 0) {
      const errors = data.fileCreate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to create file: ${errors}`);
    }

    if (!data.fileCreate.files || data.fileCreate.files.length === 0) {
      throw new Error('No file created');
    }

    const file = data.fileCreate.files[0];
    this.logger.log(`Created file in Shopify: ${file.id}`);

    return {
      id: file.id,
      url: file.image?.url || '',
    };
  }

  // ============================================================
  // SALES CHANNEL / PUBLICATION METHODS
  // ============================================================

  /**
   * Fetch all publications (sales channels) from the store
   * Publications are the channels where products/collections can be published
   * (e.g., Online Store, POS, Shop app, etc.)
   */
  async getPublications(
    credentials: ShopifyCredentials,
  ): Promise<ShopifySalesChannel[]> {
    const query = `
      query {
        publications(first: 50) {
          nodes {
            id
            name
            supportsFuturePublishing
            app {
              id
              title
            }
          }
        }
      }
    `;

    const data = await this.graphql<{
      publications: {
        nodes: Array<{
          id: string;
          name: string;
          supportsFuturePublishing: boolean;
          app?: {
            id: string;
            title: string;
          };
        }>;
      };
    }>(credentials, query);

    this.logger.log(
      `Fetched ${data.publications.nodes.length} publications from Shopify`,
    );
    return data.publications.nodes;
  }

  /**
   * Publish a collection to specified sales channels
   * @param credentials - Shopify API credentials
   * @param collectionId - The collection GID to publish
   * @param publicationIds - Array of publication GIDs to publish to
   */
  async publishCollection(
    credentials: ShopifyCredentials,
    collectionId: string,
    publicationIds: string[],
  ): Promise<{ published: string[]; errors: string[] }> {
    if (!publicationIds.length) {
      return { published: [], errors: [] };
    }

    const mutation = `
      mutation publishablePublish($id: ID!, $input: [PublicationInput!]!) {
        publishablePublish(id: $id, input: $input) {
          publishable {
            ... on Collection {
              id
              handle
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const input = publicationIds.map((publicationId) => ({
      publicationId,
    }));

    try {
      const data = await this.graphql<{
        publishablePublish: {
          publishable: { id: string; handle: string } | null;
          userErrors: Array<{ field: string[]; message: string }>;
        };
      }>(credentials, mutation, { id: collectionId, input });

      if (data.publishablePublish.userErrors.length > 0) {
        const errors = data.publishablePublish.userErrors.map((e) => e.message);
        this.logger.warn(
          `Errors publishing collection ${collectionId}: ${errors.join(', ')}`,
        );
        return { published: [], errors };
      }

      this.logger.log(
        `Published collection ${collectionId} to ${publicationIds.length} channels`,
      );
      return { published: publicationIds, errors: [] };
    } catch (error) {
      const errorMessage = getErrorMessage(error);
      this.logger.error(
        `Failed to publish collection ${collectionId}: ${errorMessage}`,
      );
      return { published: [], errors: [errorMessage] };
    }
  }

  /**
   * Unpublish a collection from specified sales channels
   * @param credentials - Shopify API credentials
   * @param collectionId - The collection GID to unpublish
   * @param publicationIds - Array of publication GIDs to unpublish from
   */
  async unpublishCollection(
    credentials: ShopifyCredentials,
    collectionId: string,
    publicationIds: string[],
  ): Promise<void> {
    if (!publicationIds.length) {
      return;
    }

    const mutation = `
      mutation publishableUnpublish($id: ID!, $input: [PublicationInput!]!) {
        publishableUnpublish(id: $id, input: $input) {
          publishable {
            ... on Collection {
              id
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const input = publicationIds.map((publicationId) => ({
      publicationId,
    }));

    const data = await this.graphql<{
      publishableUnpublish: {
        publishable: { id: string } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, { id: collectionId, input });

    if (data.publishableUnpublish.userErrors.length > 0) {
      const errors = data.publishableUnpublish.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to unpublish collection: ${errors}`);
    }

    this.logger.log(
      `Unpublished collection ${collectionId} from ${publicationIds.length} channels`,
    );
  }

  /**
   * Get publication status for a collection
   * Returns array of publication IDs where the collection is currently published
   * @param credentials - Shopify API credentials
   * @param collectionId - The collection GID to check
   */
  async getCollectionPublicationStatus(
    credentials: ShopifyCredentials,
    collectionId: string,
  ): Promise<string[]> {
    const query = `
      query collectionPublications($id: ID!) {
        collection(id: $id) {
          id
          resourcePublicationsV2(first: 50) {
            nodes {
              publication {
                id
                name
              }
              isPublished
            }
          }
        }
      }
    `;

    const data = await this.graphql<{
      collection: {
        id: string;
        resourcePublicationsV2: {
          nodes: Array<{
            publication: {
              id: string;
              name: string;
            };
            isPublished: boolean;
          }>;
        };
      } | null;
    }>(credentials, query, { id: collectionId });

    if (!data.collection) {
      return [];
    }

    const publishedChannels = data.collection.resourcePublicationsV2.nodes
      .filter((node) => node.isPublished)
      .map((node) => node.publication.id);

    return publishedChannels;
  }

  // ─── Menu / Navigation Methods ───────────────────────────────────────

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
    const menus = await this.allPages<{ menus: Page<MenuNode> }, MenuNode>(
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

    const detailData = await this.graphql<{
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

    const data = await this.graphql<{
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

    const data = await this.graphql<{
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

/**
 * Input shape for Shopify menu item creation/update.
 */
export interface ShopifyMenuItemInput {
  title: string;
  type: 'METAOBJECT' | 'HTTP' | 'FRONTPAGE';
  resourceId?: string;
  url?: string;
  items?: ShopifyMenuItemInput[];
}

export type ShopifyMenuResult = ShopifyMenu;
