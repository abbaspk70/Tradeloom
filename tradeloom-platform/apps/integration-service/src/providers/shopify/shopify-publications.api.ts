import { Logger } from '@nestjs/common';
import { getErrorMessage } from '@app/shared';
import type { ShopifySalesChannel } from '@app/shared';
import type { ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

export class ShopifyPublicationsApi {
  private readonly logger = new Logger(ShopifyPublicationsApi.name);

  constructor(private readonly client: ShopifyGraphqlClient) {}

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

    const data = await this.client.graphql<{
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
      const data = await this.client.graphql<{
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

    const data = await this.client.graphql<{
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

    const data = await this.client.graphql<{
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
}
