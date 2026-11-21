import { Logger } from '@nestjs/common';
import { FieldDefinition, TargetSubtypeDefinition } from '../base.adapter';
import type { Page, ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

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
  validations: FieldValidation[];
}

interface FieldValidation {
  name: string;
  value: string | null;
}

/** A store field with its exact type and, for a metaobject reference, the definition it points to. */
export interface ShopifyTargetField extends FieldDefinition {
  providerType: string;
  referencedDefinitionId?: string;
}

// The one definition a metaobject reference accepts (a mixed reference names several: none)
const referencedDefinitionId = (validations: FieldValidation[]) =>
  validations.find(
    (validation) => validation.name === 'metaobject_definition_id',
  )?.value ?? undefined;

export interface MetaobjectDefinitionField {
  key: string;
  name: string;
  type: {
    name: string;
  };
  required: boolean;
  description?: string;
  validations: FieldValidation[];
}

export interface MetaobjectDefinition {
  id: string;
  type: string;
  name: string;
  description?: string;
  fieldDefinitions: MetaobjectDefinitionField[];
}

export interface MetaobjectCapabilities {
  pagePrefix: string | null;
  publishable: boolean;
}

const CAPABILITIES_TTL_MS = 60_000;

export class ShopifyDefinitionsApi {
  private readonly logger = new Logger(ShopifyDefinitionsApi.name);
  private readonly capabilities = new Map<
    string,
    { at: number; value: Promise<MetaobjectCapabilities> }
  >();

  constructor(private readonly client: ShopifyGraphqlClient) {}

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

    const definitions = await this.client.allPages<
      { metaobjectDefinitions: Page<MetaobjectDefinitionNode> },
      MetaobjectDefinitionNode
    >(credentials, query, {}, (data) => data.metaobjectDefinitions);

    return definitions.map((def) => ({
      key: def.type,
      label: def.name,
      description: def.description,
    }));
  }

  /** Every metaobject definition's type by its id (what a reference field's validation names). */
  async getMetaobjectDefinitionTypes(
    credentials: ShopifyCredentials,
  ): Promise<Map<string, string>> {
    const definitions = await this.client.allPages<
      { metaobjectDefinitions: Page<{ id: string; type: string }> },
      { id: string; type: string }
    >(
      credentials,
      `query metaobjectDefinitionTypes($after: String) {
        metaobjectDefinitions(first: 100, after: $after) {
          nodes { id type }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      {},
      (data) => data.metaobjectDefinitions,
    );
    return new Map(
      definitions.map((definition) => [definition.id, definition.type]),
    );
  }

  /**
   * Where a metaobject type's pages live on the online store: `repairs` for
   * `/pages/repairs/<handle>`. Null when the type has no online store pages.
   */
  async getMetaobjectPagePrefix(
    credentials: ShopifyCredentials,
    type: string,
  ): Promise<string | null> {
    return (await this.getMetaobjectCapabilities(credentials, type)).pagePrefix;
  }

  /**
   * The online store page prefix and whether entries have a status (publishable:
   * a DRAFT entry has no page). Read once a minute per type, not on every save: a
   * change in the store's settings applies within that minute.
   */
  getMetaobjectCapabilities(
    credentials: ShopifyCredentials,
    type: string,
  ): Promise<MetaobjectCapabilities> {
    const key = `${credentials.shop_domain}/${type}`;
    const cached = this.capabilities.get(key);
    if (cached && Date.now() - cached.at < CAPABILITIES_TTL_MS) {
      return cached.value;
    }
    const value = this.fetchMetaobjectCapabilities(credentials, type);
    this.capabilities.set(key, { at: Date.now(), value });
    // A failed read is not kept: the next save asks again
    value.catch(() => this.capabilities.delete(key));
    return value;
  }

  private async fetchMetaobjectCapabilities(
    credentials: ShopifyCredentials,
    type: string,
  ): Promise<MetaobjectCapabilities> {
    const data = await this.client.graphql<{
      metaobjectDefinitionByType: {
        capabilities: {
          publishable: { enabled: boolean };
          onlineStore: { enabled: boolean; data: { urlHandle: string } | null };
        };
      } | null;
    }>(
      credentials,
      `query metaobjectCapabilities($type: String!) {
        metaobjectDefinitionByType(type: $type) {
          capabilities {
            publishable { enabled }
            onlineStore { enabled data { urlHandle } }
          }
        }
      }`,
      { type },
    );
    const capabilities = data.metaobjectDefinitionByType?.capabilities;
    return {
      pagePrefix: capabilities?.onlineStore.enabled
        ? (capabilities.onlineStore.data?.urlHandle ?? null)
        : null,
      publishable: capabilities?.publishable.enabled ?? false,
    };
  }

  /**
   * Fetch field definitions for a specific metaobject type
   */
  async getMetaobjectFieldDefinitions(
    credentials: ShopifyCredentials,
    metaobjectType: string,
  ): Promise<ShopifyTargetField[]> {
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
            validations {
              name
              value
            }
          }
        }
      }
    `;

    const data = await this.client.graphql<{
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
      providerType: field.type.name,
      referencedDefinitionId: referencedDefinitionId(field.validations),
    }));
  }

  /**
   * Fetch metafield definitions for a resource type (e.g., COLLECTION, PRODUCT)
   */
  async getMetafieldDefinitions(
    credentials: ShopifyCredentials,
    ownerType: string,
  ): Promise<ShopifyTargetField[]> {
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
            validations {
              name
              value
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `;

    const definitions = await this.client.allPages<
      { metafieldDefinitions: Page<MetafieldDefinitionNode> },
      MetafieldDefinitionNode
    >(credentials, query, { ownerType }, (data) => data.metafieldDefinitions);

    return definitions.map((field) => ({
      key: `metafields.${field.namespace}.${field.key}`,
      label: field.name,
      type: this.mapShopifyFieldType(field.type.name),
      required: false,
      description: field.description || `Namespace: ${field.namespace}`,
      providerType: field.type.name,
      referencedDefinitionId: referencedDefinitionId(field.validations),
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
      money: 'number',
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
}
