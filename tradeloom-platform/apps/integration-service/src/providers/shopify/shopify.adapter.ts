import { Logger } from '@nestjs/common';
import {
  emptyAttributePlaceholder,
  fillPlaceholders,
  getErrorMessage,
  repairPlaceholderValues,
  toText,
} from '@app/shared';
import type { RepairPlaceholderSource } from '@app/shared';
import {
  BaseProviderAdapter,
  CredentialSchema,
  FieldDefinition,
  ProviderMetadata,
  TargetTypeDefinition,
  TransformerDefinition,
  TransformContext,
  TransformResult,
} from '../base.adapter';
import {
  SHOPIFY_CREDENTIAL_SCHEMA,
  SHOPIFY_PROVIDER_KEY,
  SHOPIFY_TARGET_TYPES,
  SHOPIFY_TRANSFORMERS,
} from './shopify.constants';
import { htmlToShopifyRichText } from './html-to-richtext.util';
import { ShopifyApiService, ShopifyCredentials } from './shopify-api.service';
import { SyncResourceService } from '../../sync-resources/sync-resource.service';
import { CollectionRuleResolverService } from '../../collection-rules/collection-rule-resolver.service';
import { createHash } from 'crypto';
import { ShopifyTransientError } from './shopify-errors';

// A reference to a record with no Shopify object yet. Not a failure: Stage 2 marks
// it pending, and an event sync is repeated when the referenced object appears.
const PENDING_REFERENCE = 'has not been synced yet';
export const isPendingReference = (transformError: string): boolean =>
  transformError.includes(PENDING_REFERENCE);

export class ShopifyAdapter extends BaseProviderAdapter {
  private readonly logger = new Logger(ShopifyAdapter.name);

  constructor(
    private readonly shopifyApiService?: ShopifyApiService,
    private readonly syncResourceService?: SyncResourceService,
    private readonly collectionRuleResolver?: CollectionRuleResolverService,
  ) {
    super();
  }

  // A node's collection that will never exist (its type gets none): an empty
  // reference, not a pending one, so it is not retried after every Stage 2
  private async neverSynced(
    tenantId: string,
    config: { resourceType: string; targetType: string },
    resourceId: string,
  ): Promise<boolean> {
    if (
      !this.collectionRuleResolver ||
      config.resourceType !== 'node' ||
      config.targetType !== 'collection'
    ) {
      return false;
    }
    return !(await this.collectionRuleResolver.nodeGetsCollection(
      tenantId,
      SHOPIFY_PROVIDER_KEY,
      resourceId,
    ));
  }
  readonly providerKey = SHOPIFY_PROVIDER_KEY;

  readonly metadata: ProviderMetadata = {
    key: SHOPIFY_PROVIDER_KEY,
    name: 'Shopify',
    description: 'Sync products, collections, and pages to Shopify',
    docsUrl: 'https://shopify.dev/docs/api',
  };

  getCredentialSchema(): CredentialSchema {
    return SHOPIFY_CREDENTIAL_SCHEMA;
  }

  getTargetTypes(): TargetTypeDefinition[] {
    return SHOPIFY_TARGET_TYPES;
  }

  getFieldsForTargetType(targetType: string): FieldDefinition[] {
    const targetTypeDef = SHOPIFY_TARGET_TYPES.find(
      (t) => t.key === targetType,
    );
    return targetTypeDef?.fields || [];
  }

  getTransformers(): TransformerDefinition[] {
    return SHOPIFY_TRANSFORMERS;
  }

  transformField(context: TransformContext): TransformResult {
    const { sourceData, fieldMapping } = context;
    const { internalField, externalField, transformer, config } = fieldMapping;

    try {
      // Pass sourceData as rootObj for dynamic key lookups like [variantKey]
      const sourceValue = this.getNestedValue(
        sourceData,
        internalField,
        sourceData,
      );

      let transformedValue: unknown;

      switch (transformer) {
        case 'string':
          transformedValue = toText(sourceValue);
          break;

        case 'html':
          // Handle description objects that have html_template property
          // Resolves placeholders like {variant_name}, {entity_name} from sourceData
          transformedValue = this.extractHtml(sourceValue, sourceData);
          break;

        case 'richtext': {
          // Convert HTML to Shopify rich_text_field JSON format
          // Handle description objects that have html_template property
          const htmlValue = this.extractHtml(sourceValue, sourceData);
          transformedValue = htmlToShopifyRichText(htmlValue);
          break;
        }

        case 'number':
          // A missing number clears the field: 0 would read as a real value ("från 0 kr")
          if (sourceValue == null || sourceValue === '') {
            transformedValue = '';
            break;
          }
          transformedValue = Number(sourceValue);
          if (isNaN(transformedValue as number)) {
            return {
              field: externalField,
              value: 0,
              error: `Invalid number for field ${internalField}`,
            };
          }
          break;

        case 'boolean':
          transformedValue = Boolean(sourceValue);
          break;

        case 'image': {
          // Validate URL format
          const urlStr = toText(sourceValue);
          if (urlStr && !this.isValidUrl(urlStr)) {
            return {
              field: externalField,
              value: '',
              error: `Invalid URL for field ${internalField}`,
            };
          }
          transformedValue = urlStr;
          break;
        }

        case 'json':
          if (typeof sourceValue === 'string') {
            try {
              transformedValue = JSON.parse(sourceValue);
            } catch {
              transformedValue = sourceValue;
            }
          } else {
            transformedValue = sourceValue;
          }
          break;

        case 'template': {
          const template = (config as { template?: string })?.template || '';
          transformedValue = this.processTemplate(template, sourceData);
          break;
        }

        case 'price': {
          const numValue = sourceValue != null ? Number(sourceValue) : 0;
          const multiplier =
            (config as { multiplier?: number })?.multiplier || 1;
          transformedValue = (numValue * multiplier).toFixed(2);
          break;
        }

        case 'money': {
          // A Shopify money field: one price with the record's currency (sync data's
          // `currency`, the shop's). A missing price clears the field, like `number`.
          if (sourceValue == null || sourceValue === '') {
            transformedValue = '';
            break;
          }
          const amount = Array.isArray(sourceValue) ? NaN : Number(sourceValue);
          const currency = toText(sourceData.currency);
          if (isNaN(amount) || !currency) {
            return {
              field: externalField,
              value: '',
              error: `Invalid money for field ${internalField}: needs one price and the record's currency`,
            };
          }
          transformedValue = {
            amount: amount.toFixed(2),
            currency_code: currency,
          };
          break;
        }

        case 'multi_line_text':
          // Convert to multi_line_text_field format (plain text with newlines)
          // Handle HTML content by stripping tags but preserving line breaks
          transformedValue = this.htmlToMultiLineText(sourceValue, sourceData);
          break;

        default:
          transformedValue = sourceValue;
      }

      return { field: externalField, value: transformedValue };
    } catch (error) {
      return {
        field: externalField,
        value: null,
        error: `Transform error for ${internalField}: ${getErrorMessage(error)}`,
      };
    }
  }

  /**
   * Extract HTML string from a value that may be a raw string or
   * a description object with an html_template property (DescriptionSchemaDto).
   * When the value is a description object with placeholders, resolves them
   * from sourceData (e.g. {variant_name} -> variant option label, {entity_name} -> entity.name).
   */
  private extractHtml(
    value: unknown,
    sourceData?: Record<string, unknown>,
  ): string {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (
      typeof value === 'object' &&
      'html_template' in (value as Record<string, unknown>)
    ) {
      const descObj = value as {
        html_template?: string;
        placeholders?: string[];
      };
      const html =
        descObj.html_template != null ? String(descObj.html_template) : '';
      if (descObj.placeholders?.length && sourceData) {
        return this.resolveDescriptionPlaceholders(
          html,
          descObj.placeholders,
          sourceData,
        );
      }
      return html;
    }
    return toText(value);
  }

  /**
   * Resolve placeholders in a description HTML template from service sourceData:
   * the shared repair placeholders, escaped as the sync data's descriptionHtml fills them,
   * and the template's other listed names as paths on sourceData.
   */
  private resolveDescriptionPlaceholders(
    html: string,
    placeholders: string[],
    sourceData: Record<string, unknown>,
  ): string {
    const data = sourceData as unknown as RepairPlaceholderSource;
    return fillPlaceholders(html, repairPlaceholderValues(data), {
      // The value goes into HTML (rich text and multi-line text decode it again)
      html: true,
      fallback: (name) =>
        placeholders.includes(name)
          ? toText(this.getNestedValue(sourceData, name, sourceData))
          : emptyAttributePlaceholder(name),
    });
  }

  private isValidUrl(str: string): boolean {
    try {
      new URL(str);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Convert value to multi-line plain text format for Shopify multi_line_text_field.
   * Handles HTML content by stripping tags but preserving line breaks.
   * Also handles description objects with html_template property.
   */
  private htmlToMultiLineText(
    value: unknown,
    sourceData?: Record<string, unknown>,
  ): string {
    if (value == null) return '';

    // Handle description objects with html_template property
    let textValue: string;
    if (
      typeof value === 'object' &&
      'html_template' in (value as Record<string, unknown>)
    ) {
      const descObj = value as {
        html_template?: string;
        placeholders?: string[];
      };
      textValue =
        descObj.html_template != null ? String(descObj.html_template) : '';
      if (descObj.placeholders?.length && sourceData) {
        textValue = this.resolveDescriptionPlaceholders(
          textValue,
          descObj.placeholders,
          sourceData,
        );
      }
    } else {
      textValue = toText(value);
    }

    // Convert HTML to plain text with preserved line breaks
    return (
      textValue
        // Convert block elements to newlines
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/div>/gi, '\n')
        .replace(/<\/li>/gi, '\n')
        .replace(/<\/h[1-6]>/gi, '\n\n')
        // Remove all remaining HTML tags
        .replace(/<[^>]+>/g, '')
        // Decode common HTML entities
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        // Normalize whitespace (but preserve intentional newlines)
        .replace(/[ \t]+/g, ' ')
        // Remove excessive newlines (more than 2 in a row)
        .replace(/\n{3,}/g, '\n\n')
        // Trim whitespace from each line
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        // Final trim
        .trim()
    );
  }

  private processTemplate(
    template: string,
    data: Record<string, unknown>,
  ): string {
    return template.replace(/\{\{(\s*[\w.[\]]+\s*)\}\}/g, (_, path: string) => {
      const value = this.getNestedValue(data, path.trim(), data);
      return toText(value);
    });
  }

  /**
   * Extract a meaningful filename from URL or use field name
   * Examples:
   * - URL: https://example.com/images/product-hero.jpg -> "product-hero.jpg"
   * - Field: fields.hero_image -> "hero_image.jpg"
   */
  private extractFilename(imageUrl: string, fieldName: string): string {
    try {
      // Try to extract filename from URL
      const url = new URL(imageUrl);
      const pathname = url.pathname;
      const urlFilename = pathname.split('/').pop();

      // Check if the URL has a valid filename with extension
      if (urlFilename && urlFilename.includes('.')) {
        // Clean the filename (remove query params if any)
        const cleanFilename = urlFilename.split('?')[0];
        // Sanitize the filename (replace special chars with underscores)
        return cleanFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
      }
    } catch {
      // Invalid URL or extraction failed, continue to use field name
    }

    // Use field name as fallback
    // Remove "fields." prefix if present and sanitize
    const sanitizedFieldName = fieldName
      .replace(/^fields\./, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_');

    // Add .jpg extension if no extension present
    if (!sanitizedFieldName.includes('.')) {
      return `${sanitizedFieldName}.jpg`;
    }

    return sanitizedFieldName;
  }

  /**
   * Async version of transformField that supports image upload and other async operations.
   * Without credentials it previews: an image not uploaded yet keeps its URL, with a note.
   */
  async transformFieldAsync(
    context: TransformContext,
    tenantId: string,
    credentials: ShopifyCredentials | null,
  ): Promise<TransformResult> {
    const { sourceData, fieldMapping } = context;
    const { internalField, externalField, transformer } = fieldMapping;

    // For the shopify_image_gid transformer, handle async image upload
    if (transformer === 'shopify_image_gid') {
      if (!this.shopifyApiService || !this.syncResourceService) {
        return {
          field: externalField,
          value: null,
          error:
            'ShopifyAdapter not properly initialized with required services',
        };
      }

      try {
        const sourceValue = this.getNestedValue(
          sourceData,
          internalField,
          sourceData,
        );
        const imageUrl = toText(sourceValue);

        if (!imageUrl || !this.isValidUrl(imageUrl)) {
          return {
            field: externalField,
            value: '',
            error: imageUrl
              ? `Invalid URL for field ${internalField}`
              : undefined,
          };
        }

        // Check if image already uploaded using hash of URL as resourceId
        const imageHash = createHash('sha256').update(imageUrl).digest('hex');
        const existingSync = await this.syncResourceService.findByResource(
          tenantId,
          'shopify',
          'image',
          imageHash,
          'file',
        );

        let imageGid: string;

        if (existingSync?.externalId) {
          // Image already uploaded, use existing GID
          imageGid = existingSync.externalId;
        } else if (!credentials) {
          return {
            field: externalField,
            value: imageUrl,
            note: 'Not in Shopify yet: the sync uploads it and sends its file GID',
          };
        } else {
          // Generate meaningful filename from URL or field name
          const filename = this.extractFilename(imageUrl, externalField);

          // Upload image to Shopify
          const uploadedFile = await this.shopifyApiService.uploadImageFromUrl(
            credentials,
            imageUrl,
            filename,
          );
          imageGid = uploadedFile.id;

          // Store in SyncResource to avoid duplicate uploads (use upsert to handle race conditions)
          await this.syncResourceService.upsert(tenantId, {
            provider: 'shopify',
            resourceType: 'image',
            resourceId: imageHash,
            targetType: 'file',
            externalId: imageGid,
            externalHandle: imageUrl,
            syncStatus: 'synced',
            syncHash: imageHash,
          });
        }

        return { field: externalField, value: imageGid };
      } catch (error) {
        // Shopify trouble fails the whole target, so it is retried (with the image);
        // anything else (a broken or unsafe image URL) only drops this field
        if (error instanceof ShopifyTransientError) throw error;
        return {
          field: externalField,
          value: null,
          error: `Image upload error for ${internalField}: ${getErrorMessage(error)}`,
        };
      }
    }

    // For the shopify_reference_gid transformer, look up synced resource GID(s)
    if (transformer === 'shopify_reference_gid') {
      if (!this.syncResourceService) {
        return {
          field: externalField,
          value: null,
          error:
            'ShopifyAdapter not properly initialized with SyncResourceService',
        };
      }

      try {
        const sourceValue = this.getNestedValue(
          sourceData,
          internalField,
          sourceData,
        );

        // Debug log the extracted value
        this.logger.debug(
          `[shopify_reference_gid] Field: ${internalField} -> ${externalField}, ` +
            `Extracted value: ${JSON.stringify(sourceValue)} (type: ${typeof sourceValue})`,
        );

        // Handle empty values
        if (sourceValue == null || sourceValue === '') {
          this.logger.debug(
            `[shopify_reference_gid] Empty value for ${internalField}, skipping`,
          );
          return { field: externalField, value: '' };
        }

        // Get config for resource type and target type
        const config = fieldMapping.config as
          { resourceType?: string; targetType?: string } | undefined;
        if (!config?.resourceType || !config?.targetType) {
          return {
            field: externalField,
            value: null,
            error: `shopify_reference_gid requires resourceType and targetType in config`,
          };
        }

        // Check if sourceValue is an array (for handling multiple references like children)
        if (Array.isArray(sourceValue)) {
          const gids: string[] = [];
          const errors: string[] = [];

          // Sort items by position in descending order if they have a position field
          // Items can be either objects { id, position, ... } or primitive IDs
          // Array.isArray narrows unknown to any[]
          let sortedItems = [...(sourceValue as unknown[])];
          if (
            sortedItems.length > 0 &&
            typeof sortedItems[0] === 'object' &&
            sortedItems[0] !== null
          ) {
            // Sort by position descending (higher position = first in array)
            sortedItems = sortedItems.sort((a, b) => {
              const posA = (a as Record<string, unknown>).position;
              const posB = (b as Record<string, unknown>).position;
              if (typeof posA === 'number' && typeof posB === 'number') {
                return posB - posA; // Descending order
              }
              return 0;
            });
          }

          // Look up each resource ID
          for (const item of sortedItems) {
            // Extract resource ID - handle both objects { id: ... } and primitive IDs
            let resourceId: string;
            if (typeof item === 'object' && item !== null) {
              const id = (item as Record<string, unknown>).id;
              resourceId = toText(id);
            } else {
              resourceId = toText(item);
            }
            if (!resourceId) continue;

            this.logger.debug(
              `[shopify_reference_gid] Looking up (array): resourceType=${config.resourceType}, resourceId=${resourceId}, targetType=${config.targetType}`,
            );

            const syncResource = await this.syncResourceService.findByResource(
              tenantId,
              'shopify',
              config.resourceType,
              resourceId,
              config.targetType,
            );

            if (syncResource?.externalId) {
              this.logger.debug(
                `[shopify_reference_gid] FOUND (array): ${config.resourceType}:${resourceId} -> ${syncResource.externalId}`,
              );
              gids.push(syncResource.externalId);
            } else if (
              !(await this.neverSynced(
                tenantId,
                {
                  resourceType: config.resourceType,
                  targetType: config.targetType,
                },
                resourceId,
              ))
            ) {
              this.logger.debug(
                `[shopify_reference_gid] NOT FOUND (array): ${config.resourceType}:${resourceId} with targetType=${config.targetType}`,
              );
              errors.push(`${config.resourceType}:${resourceId}`);
            }
          }

          // Return array of GIDs
          // If some references weren't found, log warning but return the ones that were found
          if (errors.length > 0) {
            return {
              field: externalField,
              value: gids,
              error: `Some referenced resources ${PENDING_REFERENCE}: ${errors.join(', ')}`,
            };
          }

          return { field: externalField, value: gids };
        }

        // Handle single value
        const resourceId = toText(sourceValue);

        // Look up the sync resource to get Shopify GID
        // Debug log the lookup parameters
        this.logger.debug(
          `[shopify_reference_gid] Looking up: resourceType=${config.resourceType}, resourceId=${resourceId}, targetType=${config.targetType}`,
        );

        const syncResource = await this.syncResourceService.findByResource(
          tenantId,
          'shopify',
          config.resourceType,
          resourceId,
          config.targetType,
        );

        if (
          !syncResource?.externalId &&
          (await this.neverSynced(
            tenantId,
            {
              resourceType: config.resourceType,
              targetType: config.targetType,
            },
            resourceId,
          ))
        ) {
          return { field: externalField, value: '' };
        }

        if (!syncResource?.externalId) {
          // Resource hasn't been synced yet - log warning but don't fail
          // This can happen if the referenced resource hasn't been synced yet
          // Also log helpful debug info about what targetTypes exist for this resource
          this.logger.debug(
            `[shopify_reference_gid] NOT FOUND: ${config.resourceType}:${resourceId} with targetType=${config.targetType}. ` +
              `Make sure the targetType in your field mapping config matches the actual targetType used when syncing the ${config.resourceType}.`,
          );
          return {
            field: externalField,
            value: '',
            error:
              `Referenced ${config.resourceType} (${resourceId}) with targetType '${config.targetType}' ${PENDING_REFERENCE}. ` +
              `If it never will be, verify the targetType in your field mapping config matches the targetType used for syncing ${config.resourceType}s.`,
          };
        }

        this.logger.debug(
          `[shopify_reference_gid] FOUND: ${config.resourceType}:${resourceId} -> ${syncResource.externalId}`,
        );

        return { field: externalField, value: syncResource.externalId };
      } catch (error) {
        return {
          field: externalField,
          value: null,
          error: `Reference lookup error for ${internalField}: ${getErrorMessage(error)}`,
        };
      }
    }

    // For all other transformers, use the synchronous method
    return this.transformField(context);
  }

  /**
   * Async version of transformRecord that supports image upload and other async operations
   */
  async transformRecordAsync(
    sourceData: Record<string, unknown>,
    fieldMappings: Array<{
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }>,
    tenantId: string,
    credentials: ShopifyCredentials,
  ): Promise<{ data: Record<string, unknown>; errors: string[] }> {
    const result: Record<string, unknown> = {};
    const errors: string[] = [];

    for (const mapping of fieldMappings) {
      if (!mapping.enabled) continue;

      const transformResult = await this.transformFieldAsync(
        {
          sourceData,
          fieldMapping: mapping,
        },
        tenantId,
        credentials,
      );

      if (transformResult.error) {
        errors.push(transformResult.error);
      } else {
        this.setNestedValue(
          result,
          transformResult.field,
          transformResult.value,
        );
      }
    }

    return { data: result, errors };
  }
}
