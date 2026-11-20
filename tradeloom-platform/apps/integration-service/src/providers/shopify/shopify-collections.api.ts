import { Logger } from '@nestjs/common';
import type { ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

// Fields sent when creating or updating a collection
export type CollectionInput = Parameters<
  ShopifyCollectionsApi['upsertCollection']
>[2];

export class ShopifyCollectionsApi {
  private readonly logger = new Logger(ShopifyCollectionsApi.name);

  constructor(private readonly client: ShopifyGraphqlClient) {}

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

    const data = await this.client.graphql<{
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
      image?: { src?: string; altText?: string } | null;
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

    const data = await this.client.graphql<{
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
      // Shopify redirects the old handle's URL when the handle changes
      redirectNewHandle?: boolean;
      descriptionHtml?: string;
      templateSuffix?: string;
      seo?: { title?: string; description?: string };
      image?: { src?: string; altText?: string } | null;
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

    const data = await this.client.graphql<{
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
      image?: { src?: string; altText?: string } | null;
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
   * Create or update a synced collection; same rules as saveMetaobject (update the
   * stored collection, handle included, and fall back to the handle only when it
   * no longer exists).
   */
  async saveCollection(
    credentials: ShopifyCredentials,
    handle: string,
    input: CollectionInput,
    existingId: string | null,
  ): Promise<{ id: string; handle: string }> {
    if (existingId) {
      try {
        // A renamed resource keeps its old collection URL working
        return await this.updateCollection(credentials, existingId, {
          ...input,
          ...(handle && { handle, redirectNewHandle: true }),
        });
      } catch (error) {
        if (await this.client.nodeExists(credentials, existingId)) throw error;
        this.logger.warn(
          `Collection ${existingId} no longer exists in Shopify; saving by handle ${handle}`,
        );
      }
    }
    return this.upsertCollection(credentials, handle, input);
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

    const data = await this.client.graphql<{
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
}
