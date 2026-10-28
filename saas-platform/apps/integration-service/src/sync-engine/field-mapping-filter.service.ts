import { Injectable } from '@nestjs/common';

/**
 * Field Mapping Filter Service
 *
 * Separates field mappings into two categories:
 * - Data fields: Can be synced without external dependencies (Stage 1)
 * - Reference fields: Require external GIDs to exist (Stage 2)
 *
 * This enables the two-stage sync approach:
 * Stage 1: Create resources with data fields only
 * Stage 2: Update resources with reference fields
 */
@Injectable()
export class FieldMappingFilterService {
  /**
   * Split field mappings into data fields and reference fields
   *
   * @param fieldMappings - All field mappings from a mapping set
   * @returns Object with dataFields and referenceFields arrays
   *
   * @example
   * ```typescript
   * const { dataFields, referenceFields } = this.splitFieldMappings(mappings);
   * // dataFields: name, image, type (shopify_image_gid is Stage 1)
   * // referenceFields: parent, children (shopify_reference_gid is Stage 2)
   * ```
   */
  splitFieldMappings(
    fieldMappings: Array<{
      id: string;
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown> | null;
      enabled: boolean;
    }>,
  ): {
    dataFields: Array<{
      id: string;
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }>;
    referenceFields: Array<{
      id: string;
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }>;
  } {
    const dataFields: Array<{
      id: string;
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }> = [];
    const referenceFields: Array<{
      id: string;
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }> = [];

    for (const mapping of fieldMappings) {
      // Skip disabled mappings
      if (!mapping.enabled) {
        continue;
      }

      // Normalize config: convert null to undefined
      const normalizedMapping = {
        ...mapping,
        config: mapping.config ?? undefined,
      };

      // Reference transformers go to Stage 2
      if (mapping.transformer === 'shopify_reference_gid') {
        referenceFields.push(normalizedMapping);
      }
      // All other transformers are Stage 1 (including shopify_image_gid)
      // shopify_image_gid uploads the image and returns a GID, but doesn't
      // depend on other synced resources, so it's safe for Stage 1
      else {
        dataFields.push(normalizedMapping);
      }
    }

    return { dataFields, referenceFields };
  }

  /**
   * Check if a mapping set has any reference fields that require Stage 2
   *
   * @param fieldMappings - All field mappings from a mapping set
   * @returns true if any enabled shopify_reference_gid mappings exist
   *
   * @example
   * ```typescript
   * if (this.hasReferenceFields(mappings)) {
   *   // Need Stage 2 to build relationships
   * }
   * ```
   */
  hasReferenceFields(
    fieldMappings: Array<{
      transformer: string;
      enabled: boolean;
    }>,
  ): boolean {
    return fieldMappings.some(
      (m) => m.enabled && m.transformer === 'shopify_reference_gid',
    );
  }

  /**
   * Get only reference field mappings
   *
   * @param fieldMappings - All field mappings from a mapping set
   * @returns Array of only shopify_reference_gid mappings
   */
  getReferenceFields<T extends { transformer: string; enabled: boolean }>(
    fieldMappings: T[],
  ): T[] {
    return fieldMappings.filter(
      (m) => m.enabled && m.transformer === 'shopify_reference_gid',
    );
  }

  /**
   * Get only data field mappings (non-reference fields)
   *
   * @param fieldMappings - All field mappings from a mapping set
   * @returns Array of mappings excluding shopify_reference_gid
   */
  getDataFields<T extends { transformer: string; enabled: boolean }>(
    fieldMappings: T[],
  ): T[] {
    return fieldMappings.filter(
      (m) => m.enabled && m.transformer !== 'shopify_reference_gid',
    );
  }
}
