import { Injectable } from '@nestjs/common';
import { getErrorMessage, PrismaService } from '@app/shared';
import { ProviderRegistry } from '../providers/provider.registry';
import { FieldMapping, MappingSet } from '@prisma/client';
import type { Provider } from '@app/shared';

export interface MappingResult {
  success: boolean;
  data?: Record<string, unknown>;
  errors?: string[];
}

/**
 * MappingService
 *
 * Decoupled mapping logic that transforms internal records to external format
 * using mapping sets and field mappings.
 */
@Injectable()
export class MappingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerRegistry: ProviderRegistry,
  ) {}

  /**
   * Get mapping set for a specific provider, resource type, target type, and optional subtype
   */
  async getMappingSet(
    tenantId: string,
    provider: Provider,
    resourceType: string,
    targetType: string,
    targetSubtype?: string | null,
  ): Promise<(MappingSet & { fieldMappings: FieldMapping[] }) | null> {
    const result = await this.prisma.mappingSet.findUnique({
      where: {
        tenantId_provider_resourceType_targetType_targetSubtype: {
          tenantId,
          provider,
          resourceType,
          targetType,
          targetSubtype: targetSubtype ?? '',
        },
      },
      include: {
        fieldMappings: {
          where: { enabled: true },
          orderBy: { position: 'asc' },
        },
      },
    });
    return result;
  }

  /**
   * Transform a record using the mapping set
   */
  async transformRecord(
    tenantId: string,
    provider: Provider,
    resourceType: string,
    targetType: string,
    sourceRecord: Record<string, unknown>,
    targetSubtype?: string | null,
  ): Promise<MappingResult> {
    const mappingSet = await this.getMappingSet(
      tenantId,
      provider,
      resourceType,
      targetType,
      targetSubtype,
    );

    if (!mappingSet) {
      return {
        success: false,
        errors: [
          `No mapping set found for ${provider}/${resourceType}/${targetType}`,
        ],
      };
    }

    if (!mappingSet.isActive) {
      return {
        success: false,
        errors: ['Mapping set is not active'],
      };
    }

    if (mappingSet.fieldMappings.length === 0) {
      return {
        success: false,
        errors: ['No field mappings configured'],
      };
    }

    try {
      // Convert field mappings to the format expected by the provider adapter
      const fieldMappings = mappingSet.fieldMappings.map((fm) => ({
        internalField: fm.internalField,
        externalField: fm.externalField,
        transformer: fm.transformer,
        config: fm.config as Record<string, unknown> | undefined,
        enabled: fm.enabled,
      }));

      const transformedData = this.providerRegistry.transformRecord(
        provider,
        sourceRecord,
        fieldMappings,
      );

      return {
        success: true,
        data: transformedData,
      };
    } catch (error) {
      return {
        success: false,
        errors: [getErrorMessage(error, 'Unknown transformation error')],
      };
    }
  }

  /**
   * Validate that all required fields are mapped
   */
  async validateMappingCompleteness(
    tenantId: string,
    provider: Provider,
    resourceType: string,
    targetType: string,
    targetSubtype?: string | null,
  ): Promise<{ valid: boolean; missingFields: string[] }> {
    const mappingSet = await this.getMappingSet(
      tenantId,
      provider,
      resourceType,
      targetType,
      targetSubtype,
    );

    if (!mappingSet) {
      return { valid: false, missingFields: [] };
    }

    const requiredFields = this.providerRegistry
      .getFieldsForTargetType(provider, targetType)
      .filter((f) => f.required)
      .map((f) => f.key);

    const mappedFields = mappingSet.fieldMappings.map((fm) => fm.externalField);
    const missingFields = requiredFields.filter(
      (f) => !mappedFields.includes(f),
    );

    return {
      valid: missingFields.length === 0,
      missingFields,
    };
  }

  /**
   * Get all active mapping sets for a tenant
   */
  async getActiveMappingSets(tenantId: string): Promise<MappingSet[]> {
    return this.prisma.mappingSet.findMany({
      where: {
        tenantId,
        isActive: true,
      },
      include: {
        fieldMappings: {
          where: { enabled: true },
          orderBy: { position: 'asc' },
        },
      },
    });
  }
}
