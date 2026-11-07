/**
 * Base Provider Adapter
 *
 * Defines the interface that all provider adapters must implement.
 * Each provider (Shopify, WooCommerce, etc.) will have its own adapter
 * that implements this interface.
 */

// Shapes returned to the API live in the shared contracts (one source for the
// backend return types and the frontend's response check).
export type {
  CredentialFieldDefinition,
  CredentialSchema,
  FieldDefinition,
  ProviderMetadata,
  TargetSubtypeDefinition,
  TargetTypeDefinition,
  TransformerDefinition,
} from '@app/shared';
import type {
  CredentialSchema,
  FieldDefinition,
  ProviderMetadata,
  TargetTypeDefinition,
  TransformerDefinition,
} from '@app/shared';
import { toText } from '@app/shared';

export interface TransformContext {
  sourceData: Record<string, unknown>;
  fieldMapping: {
    internalField: string;
    externalField: string;
    transformer: string;
    config?: Record<string, unknown>;
  };
}

export interface TransformResult {
  field: string;
  value: unknown;
  error?: string;
  /** Preview only: what the sync does differently (an image it would upload first) */
  note?: string;
}

export abstract class BaseProviderAdapter {
  abstract readonly providerKey: string;
  abstract readonly metadata: ProviderMetadata;

  /**
   * Get the credential schema for this provider
   */
  abstract getCredentialSchema(): CredentialSchema;

  /**
   * Get all supported target types for this provider
   */
  abstract getTargetTypes(): TargetTypeDefinition[];

  /**
   * Get fields for a specific target type
   */
  abstract getFieldsForTargetType(targetType: string): FieldDefinition[];

  /**
   * Get all supported transformers for this provider
   */
  abstract getTransformers(): TransformerDefinition[];

  /**
   * Transform a single field value using the specified transformer
   */
  abstract transformField(context: TransformContext): TransformResult;

  /**
   * Transform an entire source record into the target format
   */
  transformRecord(
    sourceData: Record<string, unknown>,
    fieldMappings: Array<{
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }>,
  ): { data: Record<string, unknown>; errors: string[] } {
    const result: Record<string, unknown> = {};
    const errors: string[] = [];

    for (const mapping of fieldMappings) {
      if (!mapping.enabled) continue;

      const transformResult = this.transformField({
        sourceData,
        fieldMapping: mapping,
      });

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

  /**
   * Helper to set nested values like "variants[0].price"
   */
  protected setNestedValue(
    obj: Record<string, unknown>,
    path: string,
    value: unknown,
  ): void {
    const parts = path.split(/\.|\[|\]/).filter(Boolean);
    let current: Record<string, unknown> = obj;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      const nextPart = parts[i + 1];
      const isNextArray = !isNaN(Number(nextPart));

      if (!(part in current)) {
        current[part] = isNextArray ? [] : {};
      }
      current = current[part] as Record<string, unknown>;
    }

    const lastPart = parts[parts.length - 1];
    current[lastPart] = value;
  }

  /**
   * Helper to get nested values like "entity.name" or "serviceTemplate.variantSchema.options[variantKey]"
   * Supports dynamic key lookup using [fieldName] syntax where fieldName is resolved from the root object.
   * Supports array iteration using [] syntax for extracting values from array items.
   *
   * Examples:
   * - "entity.name" -> obj.entity.name
   * - "serviceTemplate.variantSchema.options[variantKey]" -> obj.serviceTemplate.variantSchema.options[obj.variantKey]
   * - "serviceTemplate.variantSchema.options[variantKey].label" -> obj.serviceTemplate.variantSchema.options[obj.variantKey].label
   * - "children[].id" -> array of id values from each child: [child1.id, child2.id, ...]
   * - "children[].name" -> array of name values from each child: [child1.name, child2.name, ...]
   */
  protected getNestedValue(
    obj: Record<string, unknown>,
    path: string,
    rootObj?: Record<string, unknown>,
  ): unknown {
    // Use rootObj for dynamic key lookups, defaults to obj if not provided
    const root = rootObj || obj;

    // Split by dots, but preserve [bracket] content
    const parts = this.parseFieldPath(path);
    let current: unknown = obj;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (current === null || current === undefined) return undefined;

      // Check if this part is an array iteration marker []
      if (part === '[]') {
        // Current value must be an array
        if (!Array.isArray(current)) return undefined;

        // Get the remaining path after []
        const remainingPath = parts.slice(i + 1).join('.');

        if (!remainingPath) {
          // No remaining path, return the array as-is
          return current;
        }

        // Map over each array item and extract the remaining path
        return current
          .map((item) => {
            if (item === null || item === undefined) return undefined;
            return this.getNestedValue(
              item as Record<string, unknown>,
              remainingPath,
              root,
            );
          })
          .filter((v) => v !== undefined);
      }

      // Check if this part is a dynamic key lookup like [variantKey]
      const dynamicKeyMatch = part.match(/^\[([^\]]+)\]$/);
      if (dynamicKeyMatch) {
        // Get the dynamic key from the root object
        const keyFieldName = dynamicKeyMatch[1];
        const dynamicKey = this.getNestedValue(root, keyFieldName, root);
        if (dynamicKey === null || dynamicKey === undefined) return undefined;
        const key = toText(dynamicKey);
        // A list (variantSchema options) is looked up by its items' `key`
        current = Array.isArray(current)
          ? current.find(
              (item) => (item as { key?: unknown } | null)?.key === key,
            )
          : (current as Record<string, unknown>)[key];
      } else {
        current = (current as Record<string, unknown>)[part];
      }
    }

    return current;
  }

  /**
   * Parse a field path into parts, preserving bracket notation.
   * "serviceTemplate.variantSchema.options[variantKey].label"
   * -> ["serviceTemplate", "variantSchema", "options", "[variantKey]", "label"]
   * "children[].id" -> ["children", "[]", "id"]
   * "children[].name" -> ["children", "[]", "name"]
   */
  private parseFieldPath(path: string): string[] {
    const parts: string[] = [];
    let current = '';
    let inBracket = false;

    for (let i = 0; i < path.length; i++) {
      const char = path[i];

      if (char === '[') {
        if (current) {
          parts.push(current);
          current = '';
        }
        inBracket = true;
        current = '[';
      } else if (char === ']') {
        current += ']';
        parts.push(current);
        current = '';
        inBracket = false;
      } else if (char === '.' && !inBracket) {
        if (current) {
          parts.push(current);
          current = '';
        }
      } else {
        current += char;
      }
    }

    if (current) {
      parts.push(current);
    }

    return parts;
  }
}
