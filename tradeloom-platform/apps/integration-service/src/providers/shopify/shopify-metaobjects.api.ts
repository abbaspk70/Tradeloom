import { Logger } from '@nestjs/common';
import type { ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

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

// What a save sets besides fields: the online store template, and the status of an
// entry of a publishable type (a DRAFT has no store page)
export interface MetaobjectCapabilitiesInput {
  onlineStore?: { templateSuffix?: string };
  publishable?: { status: 'ACTIVE' | 'DRAFT' };
}

export class ShopifyMetaobjectsApi {
  private readonly logger = new Logger(ShopifyMetaobjectsApi.name);

  constructor(private readonly client: ShopifyGraphqlClient) {}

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

    const data = await this.client.graphql<{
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
      capabilities?: MetaobjectCapabilitiesInput;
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
        // Only a metaobject with an online store page has a URL to redirect
        ...(options.handle &&
          options.capabilities?.onlineStore && { redirectNewHandle: true }),
        fields: fieldArray,
        ...(options.capabilities && { capabilities: options.capabilities }),
      },
    };

    const data = await this.client.graphql<{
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

    const data = await this.client.graphql<{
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
   * @param capabilities - Optional capabilities (templateSuffix for online store, publishable status)
   */
  async upsertMetaobject(
    credentials: ShopifyCredentials,
    metaobjectType: string,
    handle: string,
    fields: Record<string, unknown>,
    capabilities?: MetaobjectCapabilitiesInput,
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
      capabilities?: MetaobjectCapabilitiesInput;
    } = {
      fields: fieldArray,
    };

    // Add capabilities if provided (templateSuffix for online store rendering, status)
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

    const data = await this.client.graphql<{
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
    capabilities: MetaobjectCapabilitiesInput | undefined,
    existingId: string | null,
  ): Promise<{ id: string; handle: string }> {
    if (existingId) {
      try {
        return await this.updateMetaobject(credentials, existingId, fields, {
          handle: handle || undefined,
          capabilities,
        });
      } catch (error) {
        if (await this.client.nodeExists(credentials, existingId)) throw error;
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
}
