import { getErrorMessage } from '@app/shared';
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
  WOOCOMMERCE_CREDENTIAL_SCHEMA,
  WOOCOMMERCE_PROVIDER_KEY,
  WOOCOMMERCE_TARGET_TYPES,
  WOOCOMMERCE_TRANSFORMERS,
} from './woocommerce.constants';

export class WooCommerceAdapter extends BaseProviderAdapter {
  readonly providerKey = WOOCOMMERCE_PROVIDER_KEY;

  readonly metadata: ProviderMetadata = {
    key: WOOCOMMERCE_PROVIDER_KEY,
    name: 'WooCommerce',
    description: 'Sync products, categories, and orders to WooCommerce',
    docsUrl: 'https://woocommerce.github.io/woocommerce-rest-api-docs/',
  };

  getCredentialSchema(): CredentialSchema {
    return WOOCOMMERCE_CREDENTIAL_SCHEMA;
  }

  getTargetTypes(): TargetTypeDefinition[] {
    return WOOCOMMERCE_TARGET_TYPES;
  }

  getFieldsForTargetType(targetType: string): FieldDefinition[] {
    const targetTypeDef = WOOCOMMERCE_TARGET_TYPES.find(
      (t) => t.key === targetType,
    );
    return targetTypeDef?.fields || [];
  }

  getTransformers(): TransformerDefinition[] {
    return WOOCOMMERCE_TRANSFORMERS;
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
          transformedValue = sourceValue != null ? String(sourceValue) : '';
          break;

        case 'html':
          transformedValue = sourceValue != null ? String(sourceValue) : '';
          break;

        case 'number':
          transformedValue = sourceValue != null ? Number(sourceValue) : 0;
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

        case 'image':
          transformedValue = sourceValue != null ? String(sourceValue) : '';
          break;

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

        case 'template':
          const template = (config as { template?: string })?.template || '';
          transformedValue = this.processTemplate(template, sourceData);
          break;

        case 'woo_image':
          const altField = (config as { altField?: string })?.altField;
          const altText = altField
            ? this.getNestedValue(sourceData, altField, sourceData)
            : '';
          transformedValue = {
            src: sourceValue != null ? String(sourceValue) : '',
            alt: altText != null ? String(altText) : '',
          };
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

  private processTemplate(
    template: string,
    data: Record<string, unknown>,
  ): string {
    return template.replace(
      /\{\{(\s*[\w.\[\]]+\s*)\}\}/g,
      (_, path: string) => {
        const value = this.getNestedValue(data, path.trim(), data);
        return value != null ? String(value) : '';
      },
    );
  }
}
