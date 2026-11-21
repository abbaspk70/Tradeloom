import { Injectable, Logger } from '@nestjs/common';
import { getErrorMessage, isPageShown, toText } from '@app/shared';
import type { Provider } from '@app/shared';
import { ShopifyApiService } from './shopify-api.service';
import type { ShopifyCredentials } from './shopify-api.service';
import type { MetaobjectCapabilitiesInput } from './shopify-metaobjects.api';
import { CollectionRuleResolverService } from '../../collection-rules/collection-rule-resolver.service';

/**
 * The Shopify side of a sync: turns a mapping set's transformed data into a
 * metaobject or smart collection (rules, metafields, SEO, image, auto-publish)
 * and deletes synced items. The sync processor keeps the job lifecycle and
 * calls this for provider 'shopify'.
 */
@Injectable()
export class ShopifySyncTarget {
  private readonly logger = new Logger(ShopifySyncTarget.name);

  constructor(
    private readonly shopifyApiService: ShopifyApiService,
    private readonly collectionRuleResolver: CollectionRuleResolverService,
  ) {}

  /**
   * Sync data to Shopify
   * @param credentials - Shopify API credentials
   * @param targetType - The target type (e.g., 'metaobject', 'product', 'collection')
   * @param targetSubtype - The target subtype (e.g., metaobject type handle)
   * @param transformedData - The transformed data to sync
   * @param existingExternalId - The existing external ID if updating
   * @param sourceData - The original source data
   * @param templateSuffix - Optional template suffix for online store rendering
   * @param provider - The provider name
   * @param ruleContext - Context for resolving collection rules
   * @param fieldMappings - Field mappings for metafield type resolution
   */
  async syncToShopify(
    credentials: ShopifyCredentials,
    targetType: string,
    targetSubtype: string | null,
    transformedData: Record<string, unknown>,
    existingExternalId: string | null,
    sourceData: Record<string, unknown>,
    templateSuffix?: string | null,
    provider?: Provider,
    ruleContext?: {
      tenantId: string;
      syncResourceId: string;
      resourceType: string;
      resourceTypeKey: string;
    },
    fieldMappings?: Array<{
      externalField: string;
      transformer: string;
      enabled?: boolean;
      config?: Record<string, unknown>;
    }>,
  ): Promise<{ externalId: string | null; externalHandle: string | null }> {
    if (targetType === 'metaobject' && targetSubtype) {
      // Get handle from transformed data or generate from source slug
      const handle =
        (transformedData['handle'] as string) ||
        (sourceData['slug'] as string) ||
        '';

      // Get fields - they should be in the transformed data under 'fields' or at the root level
      let fields: Record<string, unknown>;
      if (
        transformedData['fields'] &&
        typeof transformedData['fields'] === 'object'
      ) {
        fields = transformedData['fields'] as Record<string, unknown>;
      } else {
        // If fields are at root level, extract them (excluding reserved/collection-specific keys)
        fields = { ...transformedData };
        delete fields['handle'];
        // Remove 'metafields' - this is for collections, not metaobjects
        // Metaobjects use direct field names, not metafields
        delete fields['metafields'];
      }

      this.logger.log(
        `Syncing to Shopify metaobject ${targetSubtype} with handle: ${handle}`,
      );
      this.logger.debug(`Fields: ${JSON.stringify(fields)}`);

      // A type with statuses (publishable) shows only the pages of records still
      // shown; every save sends one, or Shopify leaves new entries DRAFT
      const { publishable } =
        await this.shopifyApiService.getMetaobjectCapabilities(
          credentials,
          targetSubtype,
        );
      const capabilities: MetaobjectCapabilitiesInput = {
        ...(templateSuffix && { onlineStore: { templateSuffix } }),
        ...(publishable && {
          publishable: {
            status: isPageShown(sourceData) ? 'ACTIVE' : 'DRAFT',
          },
        }),
      };

      if (templateSuffix) {
        this.logger.log(`Using templateSuffix: ${templateSuffix}`);
      }

      // Update the metaobject synced before (renaming its handle), else upsert by handle
      const result = await this.shopifyApiService.saveMetaobject(
        credentials,
        targetSubtype,
        handle,
        fields,
        Object.keys(capabilities).length > 0 ? capabilities : undefined,
        existingExternalId,
      );

      return { externalId: result.id, externalHandle: result.handle };
    }

    // Handle collection target type
    if (targetType === 'collection') {
      // Collection sync requires a rule template or override - skip if none exists
      if (!ruleContext || !provider) {
        this.logger.warn('Collection sync skipped: missing rule context');
        return { externalId: null, externalHandle: null };
      }

      // Resolve collection rules - this checks for override first, then template
      const ruleSet = await this.collectionRuleResolver.getResolvedRules(
        ruleContext.tenantId,
        provider,
        ruleContext.syncResourceId,
        ruleContext.resourceType,
        ruleContext.resourceTypeKey,
        sourceData,
      );

      // Skip sync if no rule template/override exists for this resource type + key
      if (!ruleSet || ruleSet.rules.length === 0) {
        this.logger.log(
          `Collection sync skipped for ${ruleContext.resourceType}/${ruleContext.resourceTypeKey}: no collection rule template defined`,
        );
        return { externalId: null, externalHandle: null };
      }

      // Get handle from transformed data or generate from source slug
      const handle =
        (transformedData['handle'] as string) ||
        (sourceData['slug'] as string) ||
        '';
      const title =
        (transformedData['title'] as string) ||
        (sourceData['name'] as string) ||
        '';

      // Extract metafields from transformed data (pass field mappings for type resolution)
      const metafields = this.extractMetafieldsFromTransformedData(
        transformedData,
        fieldMappings,
      );
      if (metafields.length > 0) {
        this.logger.log(
          `Extracted ${metafields.length} metafield(s) for collection sync`,
        );
      }

      // Build collection input from transformed data
      const collectionInput: {
        title: string;
        descriptionHtml?: string;
        templateSuffix?: string;
        seo?: { title?: string; description?: string };
        image?: { src?: string; altText?: string } | null;
        ruleSet: {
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
      } = {
        title,
        ruleSet, // Always include ruleSet for smart collections
      };

      // Add metafields if present
      if (metafields.length > 0) {
        collectionInput.metafields = metafields;
      }

      // Add description if present
      if (transformedData['descriptionHtml']) {
        collectionInput.descriptionHtml = transformedData[
          'descriptionHtml'
        ] as string;
      } else if (transformedData['description']) {
        collectionInput.descriptionHtml = transformedData[
          'description'
        ] as string;
      }

      // Add template suffix if provided
      if (templateSuffix) {
        collectionInput.templateSuffix = templateSuffix;
        this.logger.log(`Using templateSuffix: ${templateSuffix}`);
      }

      // Add SEO if present
      if (transformedData['seoTitle'] || transformedData['seoDescription']) {
        collectionInput.seo = {
          title: transformedData['seoTitle'] as string | undefined,
          description: transformedData['seoDescription'] as string | undefined,
        };
      }

      // The record's image; a mapped image that is empty removes the collection's
      // (Shopify keeps the old one when `image` is left out). Without an image
      // mapping the collection's image is not ours to touch.
      if (transformedData['image']) {
        collectionInput.image = {
          src: transformedData['image'] as string,
          altText: (transformedData['imageAlt'] as string) || title,
        };
      } else if (
        fieldMappings?.some(
          (m) => m.enabled !== false && m.externalField === 'image',
        )
      ) {
        collectionInput.image = null;
      }

      this.logger.log(
        `Syncing to Shopify smart collection with handle: ${handle}`,
      );
      this.logger.log(
        `Adding ${ruleSet.rules.length} collection rule(s) with disjunctive=${ruleSet.appliedDisjunctively}`,
      );
      if (collectionInput.metafields && collectionInput.metafields.length > 0) {
        this.logger.log(
          `Including ${collectionInput.metafields.length} metafield(s): ${collectionInput.metafields.map((m) => `${m.namespace}.${m.key}`).join(', ')}`,
        );
      }
      this.logger.debug(`Collection input: ${JSON.stringify(collectionInput)}`);

      // Update the collection synced before (renaming its handle), else upsert by handle
      const result = await this.shopifyApiService.saveCollection(
        credentials,
        handle,
        collectionInput,
        existingExternalId,
      );

      // Auto-publish to configured sales channels if enabled
      if (
        credentials.auto_publish_collections !== false &&
        credentials.sales_channel_ids?.length &&
        result.id
      ) {
        try {
          const publishResult = await this.shopifyApiService.publishCollection(
            credentials,
            result.id,
            credentials.sales_channel_ids,
          );
          if (publishResult.published.length > 0) {
            this.logger.log(
              `Auto-published collection ${result.handle} to ${publishResult.published.length} sales channel(s)`,
            );
          }
          if (publishResult.errors.length > 0) {
            this.logger.warn(
              `Auto-publish had ${publishResult.errors.length} error(s): ${publishResult.errors.join(', ')}`,
            );
          }
        } catch (publishError) {
          // Log but don't fail the sync - collection was created successfully
          this.logger.warn(
            `Auto-publish failed for collection ${result.handle}: ${getErrorMessage(publishError)}`,
          );
        }
      }

      return { externalId: result.id, externalHandle: result.handle };
    }

    // Handle other Shopify target types (product, page, etc.)
    this.logger.warn(`Shopify target type ${targetType} not yet implemented`);
    return { externalId: null, externalHandle: null };
  }

  /**
   * Delete a synced item from Shopify
   */
  async deleteFromShopify(
    credentials: ShopifyCredentials,
    targetType: string,
    externalId: string,
  ): Promise<void> {
    switch (targetType) {
      case 'metaobject':
        await this.shopifyApiService.deleteMetaobject(credentials, externalId);
        return;
      case 'collection':
        await this.shopifyApiService.deleteCollection(credentials, externalId);
        return;
      case 'product':
        await this.shopifyApiService.deleteProduct(credentials, externalId);
        return;
      default:
        this.logger.warn(
          `Shopify delete for ${targetType} not yet implemented`,
        );
        return;
    }
  }

  /**
   * Extract metafields from transformed data
   * The transformer creates nested structure: { metafields: { namespace: { key: value } } }
   * We need to convert this to Shopify format: [{ namespace, key, type, value }]
   *
   * @param transformedData - The transformed data containing metafields
   * @param fieldMappings - Field mappings to determine correct type for reference fields
   */
  private extractMetafieldsFromTransformedData(
    transformedData: Record<string, unknown>,
    fieldMappings?: Array<{
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
    }>,
  ): Array<{ namespace: string; key: string; type: string; value: string }> {
    const metafields: Array<{
      namespace: string;
      key: string;
      type: string;
      value: string;
    }> = [];

    // Check if there's a nested 'metafields' object in the transformed data
    const metafieldsObj = transformedData['metafields'];
    if (!metafieldsObj || typeof metafieldsObj !== 'object') {
      return metafields;
    }

    // Iterate through namespaces
    for (const [namespace, namespaceObj] of Object.entries(
      metafieldsObj as Record<string, unknown>,
    )) {
      if (!namespaceObj || typeof namespaceObj !== 'object') {
        continue;
      }

      // Iterate through keys within the namespace
      for (const [key, fieldValue] of Object.entries(
        namespaceObj as Record<string, unknown>,
      )) {
        // Skip if value is null/undefined/empty
        if (
          fieldValue === null ||
          fieldValue === undefined ||
          fieldValue === ''
        ) {
          continue;
        }

        // Build the full external field path for lookup
        const externalFieldPath = `metafields.${namespace}.${key}`;

        // Find the corresponding field mapping to determine the correct type
        const fieldMapping = fieldMappings?.find(
          (fm) => fm.externalField === externalFieldPath,
        );

        // Determine type based on transformer or value type
        let type: string;
        let value: string;

        // Check if this is a reference field (shopify_reference_gid transformer)
        if (fieldMapping?.transformer === 'shopify_reference_gid') {
          const config = fieldMapping.config as
            { targetType?: string } | undefined;
          const targetType = config?.targetType;
          const isArray = Array.isArray(fieldValue);

          // Determine the base reference type
          let baseType: string;
          switch (targetType) {
            case 'metaobject':
              baseType = 'metaobject_reference';
              break;
            case 'collection':
              baseType = 'collection_reference';
              break;
            case 'product':
              baseType = 'product_reference';
              break;
            default: {
              // Fallback: try to detect from GID format
              const gidStr = isArray
                ? toText(fieldValue[0])
                : toText(fieldValue);
              if (gidStr.includes('Metaobject')) {
                baseType = 'metaobject_reference';
              } else if (gidStr.includes('Collection')) {
                baseType = 'collection_reference';
              } else if (gidStr.includes('Product')) {
                baseType = 'product_reference';
              } else {
                baseType = 'single_line_text_field';
              }
            }
          }

          // Use list type if value is an array
          if (isArray) {
            type = `list.${baseType}`;
            // For list types, value must be a JSON array of GIDs
            value = JSON.stringify(fieldValue);
          } else {
            type = baseType;
            value = toText(fieldValue);
          }
        } else if (fieldMapping?.transformer === 'money') {
          // { amount, currency_code } is a money value, not JSON
          type = 'money';
          value = JSON.stringify(fieldValue);
        } else if (Array.isArray(fieldValue)) {
          // Handle non-reference arrays
          type = 'list.single_line_text_field';
          value = JSON.stringify(fieldValue);
        } else if (typeof fieldValue === 'boolean') {
          type = 'boolean';
          value = fieldValue.toString();
        } else if (typeof fieldValue === 'number') {
          type = Number.isInteger(fieldValue)
            ? 'number_integer'
            : 'number_decimal';
          value = fieldValue.toString();
        } else if (typeof fieldValue === 'object') {
          type = 'json';
          value = JSON.stringify(fieldValue);
        } else {
          // Default to single_line_text_field for strings
          type = 'single_line_text_field';
          value = toText(fieldValue);
        }

        metafields.push({ namespace, key, type, value });
        this.logger.debug(
          `Extracted metafield: ${namespace}.${key} = ${value} (type: ${type})`,
        );
      }
    }

    return metafields;
  }
}
