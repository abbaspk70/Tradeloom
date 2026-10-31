import { Injectable, Logger } from '@nestjs/common';
import { getErrorMessage, PrismaService } from '@app/shared';
import type { Provider } from '@app/shared';
import { Prisma } from '@prisma/client';
import {
  ShopifyApiService,
  ShopifyCredentials,
} from '../providers/shopify/shopify-api.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { RelationshipBuilderService } from './relationship-builder.service';
import { SourceDataService } from '../source-data/source-data.service';

/**
 * Re-runs relationship building outside a bulk Stage 2: for resources still
 * waiting on references (after each Stage 2, and from the Shopify connection
 * page), and as a forced rebuild of every synced resource.
 */
@Injectable()
export class RelationshipRetryService {
  private readonly logger = new Logger(RelationshipRetryService.name);

  constructor(
    private readonly connectionCredentials: ConnectionCredentialsService,
    private readonly prisma: PrismaService,
    private readonly shopifyApiService: ShopifyApiService,
    private readonly fieldMappingFilter: FieldMappingFilterService,
    private readonly relationshipBuilder: RelationshipBuilderService,
    private readonly sourceData: SourceDataService,
  ) {}

  /**
   * Retry building relationships for ALL resources that have pending relationships
   *
   * This should be called after syncing additional resource types to resolve
   * cross-resource references that were previously unavailable.
   *
   * @param tenantId - Tenant ID
   * @param provider - Provider (e.g., 'shopify')
   * @returns Summary of retry results
   */
  async retryAllPendingRelationships(
    tenantId: string,
    provider: Provider,
  ): Promise<{
    total: number;
    succeeded: number;
    stillPending: number;
    failed: number;
  }> {
    this.logger.log(
      `Retrying all pending relationships for tenant ${tenantId}, provider ${provider}`,
    );

    // Find all resources with pending relationships
    // Exclude deleted resources to prevent Stage 2 from running on unsynced resources
    const pendingResources = await this.prisma.syncResource.findMany({
      where: {
        tenantId,
        provider,
        syncStage: 'relationships_pending',
        syncStatus: { notIn: ['deleted', 'unsyncing', 'delete_failed'] },
        externalId: { not: null }, // Must have been synced in Stage 1
      },
    });

    if (pendingResources.length === 0) {
      this.logger.log('No pending relationships to retry');
      return { total: 0, succeeded: 0, stillPending: 0, failed: 0 };
    }

    this.logger.log(
      `Found ${pendingResources.length} resources with pending relationships`,
    );

    // Get credentials
    const connection = await this.prisma.externalConnection.findFirst({
      where: {
        tenantId,
        provider,
        isActive: true,
      },
    });

    if (!connection) {
      throw new Error(
        `No active connection found for tenant ${tenantId} and provider ${provider}`,
      );
    }

    const credentials =
      this.connectionCredentials.read<ShopifyCredentials>(connection);

    let succeeded = 0;
    let stillPending = 0;
    let failed = 0;

    // Process each pending resource
    for (const sr of pendingResources) {
      try {
        // Get mapping set for this resource type AND targetType
        // Important: match both resourceType and targetType to get the correct field mappings
        const mappingSet = await this.prisma.mappingSet.findFirst({
          where: {
            tenantId,
            provider,
            resourceType: sr.resourceType,
            targetType: sr.targetType, // Match targetType too!
            isActive: true,
          },
          include: {
            fieldMappings: true,
          },
        });

        if (!mappingSet) {
          this.logger.warn(
            `No mapping set found for ${sr.resourceType}/${sr.targetType}, skipping`,
          );
          continue;
        }

        // Normalize field mappings
        const normalizedMappings = mappingSet.fieldMappings.map((fm) => ({
          id: fm.id,
          internalField: fm.internalField,
          externalField: fm.externalField,
          transformer: fm.transformer,
          config: (fm.config as Record<string, unknown> | null) ?? undefined,
          enabled: fm.enabled,
        }));

        const { referenceFields } =
          this.fieldMappingFilter.splitFieldMappings(normalizedMappings);

        if (referenceFields.length === 0) {
          // No reference fields, mark as complete
          await this.prisma.syncResource.update({
            where: { id: sr.id },
            data: {
              relationshipsSyncedAt: new Date(),
              syncStage: 'complete',
              relationshipErrors: Prisma.JsonNull,
            },
          });
          succeeded++;
          continue;
        }

        const sourceData = await this.sourceData.load(
          tenantId,
          sr.resourceType,
          sr.resourceId,
        );

        // Try building relationships
        await this.relationshipBuilder.buildRelationships(
          tenantId,
          provider,
          sr.resourceType,
          sr.resourceId,
          sr.targetType,
          credentials,
          referenceFields,
          sourceData,
        );

        // Check if it's still pending or completed
        const updatedSr = await this.prisma.syncResource.findUnique({
          where: { id: sr.id },
        });

        if (updatedSr?.syncStage === 'complete') {
          succeeded++;
        } else {
          stillPending++;
        }
      } catch (error) {
        this.logger.error(
          `Failed to retry relationships for ${sr.resourceType}:${sr.resourceId} (targetType=${sr.targetType}): ${getErrorMessage(error)}`,
        );
        failed++;
      }
    }

    this.logger.log(
      `Retry complete: ${succeeded} succeeded, ${stillPending} still pending, ${failed} failed`,
    );

    return {
      total: pendingResources.length,
      succeeded,
      stillPending,
      failed,
    };
  }

  /**
   * Force rebuild relationships for ALL synced resources (regardless of syncStage)
   *
   * Unlike retryAllPendingRelationships which only processes resources with
   * syncStage='relationships_pending', this method processes ALL resources
   * that have been synced (have an externalId).
   *
   * Use this when:
   * - Relationships are missing but resources show as 'complete'
   * - Debugging relationship issues
   * - After manually correcting field mappings
   *
   * @param tenantId - Tenant ID
   * @param provider - Provider (e.g., 'shopify')
   * @param resourceType - Optional: filter by resource type ('entity', 'node', 'service')
   * @param clearFirst - If true, clear reference fields before setting them (useful for reordering)
   * @returns Summary of rebuild results
   */
  async forceRebuildAllRelationships(
    tenantId: string,
    provider: Provider,
    resourceType?: string,
    clearFirst?: boolean,
  ): Promise<{
    total: number;
    succeeded: number;
    stillPending: number;
    failed: number;
    skipped: number;
  }> {
    this.logger.log(
      `Force rebuilding ALL relationships for tenant ${tenantId}, provider ${provider}${resourceType ? `, type ${resourceType}` : ''}`,
    );

    // Build where clause - include ALL synced resources (not just pending)
    const whereClause: Prisma.SyncResourceWhereInput = {
      tenantId,
      provider,
      syncStatus: { notIn: ['deleted', 'unsyncing', 'delete_failed'] },
      externalId: { not: null }, // Must have been synced
    };

    if (resourceType) {
      whereClause.resourceType = resourceType;
    }

    // Find all synced resources
    const syncResources = await this.prisma.syncResource.findMany({
      where: whereClause,
    });

    if (syncResources.length === 0) {
      this.logger.log('No synced resources found to rebuild relationships');
      return { total: 0, succeeded: 0, stillPending: 0, failed: 0, skipped: 0 };
    }

    this.logger.log(
      `Found ${syncResources.length} synced resources to rebuild relationships`,
    );

    // Get credentials
    const connection = await this.prisma.externalConnection.findFirst({
      where: {
        tenantId,
        provider,
        isActive: true,
      },
    });

    if (!connection) {
      throw new Error(
        `No active connection found for tenant ${tenantId} and provider ${provider}`,
      );
    }

    const credentials =
      this.connectionCredentials.read<ShopifyCredentials>(connection);

    let succeeded = 0;
    let stillPending = 0;
    let failed = 0;
    let skipped = 0;

    // Group resources by type for efficient mapping set lookup
    const resourcesByType = new Map<string, typeof syncResources>();
    for (const sr of syncResources) {
      if (!resourcesByType.has(sr.resourceType)) {
        resourcesByType.set(sr.resourceType, []);
      }
      resourcesByType.get(sr.resourceType)!.push(sr);
    }

    // Process each resource type
    for (const [resType, resources] of resourcesByType) {
      // Get ALL mapping sets for this resource type (there may be multiple, e.g., collection + metaobject)
      const mappingSets = await this.prisma.mappingSet.findMany({
        where: {
          tenantId,
          provider,
          resourceType: resType,
          isActive: true,
        },
        include: {
          fieldMappings: true,
        },
      });

      if (mappingSets.length === 0) {
        this.logger.warn(
          `No mapping sets found for ${resType}, skipping ${resources.length} resources`,
        );
        skipped += resources.length;
        continue;
      }

      this.logger.log(
        `Found ${mappingSets.length} mapping set(s) for ${resType}: ${mappingSets.map((ms) => ms.targetType).join(', ')}`,
      );

      // Process each resource - match to the correct mapping set by targetType
      for (const sr of resources) {
        try {
          // Find the mapping set that matches this SyncResource's targetType
          const mappingSet = mappingSets.find(
            (ms) => ms.targetType === sr.targetType,
          );

          if (!mappingSet) {
            this.logger.warn(
              `No mapping set found for ${resType} with targetType=${sr.targetType}, skipping ${sr.resourceId}`,
            );
            skipped++;
            continue;
          }

          // Normalize field mappings
          const normalizedMappings = mappingSet.fieldMappings.map((fm) => ({
            id: fm.id,
            internalField: fm.internalField,
            externalField: fm.externalField,
            transformer: fm.transformer,
            config: (fm.config as Record<string, unknown> | null) ?? undefined,
            enabled: fm.enabled,
          }));

          const { referenceFields } =
            this.fieldMappingFilter.splitFieldMappings(normalizedMappings);

          if (referenceFields.length === 0) {
            // No reference fields for this mapping set
            this.logger.debug(
              `No reference fields for ${resType}/${sr.targetType}, marking ${sr.resourceId} as complete`,
            );
            if (sr.syncStage !== 'complete') {
              await this.prisma.syncResource.update({
                where: { id: sr.id },
                data: {
                  relationshipsSyncedAt: new Date(),
                  syncStage: 'complete',
                  relationshipErrors: Prisma.JsonNull,
                },
              });
            }
            succeeded++;
            continue;
          }

          const sourceData = await this.sourceData.load(
            tenantId,
            resType,
            sr.resourceId,
          );

          // If clearFirst is enabled, clear reference fields before rebuilding
          // This is useful for reordering relationships (e.g., sorting services)
          if (clearFirst && sr.targetType === 'metaobject' && sr.externalId) {
            try {
              // Build empty values for all reference fields
              const emptyFields: Record<string, string> = {};
              for (const rf of referenceFields) {
                // Extract the field key from external field path (e.g., "fields.services" -> "services")
                const fieldKey = rf.externalField.startsWith('fields.')
                  ? rf.externalField.substring(7)
                  : rf.externalField;
                emptyFields[fieldKey] = '[]'; // Empty JSON array for list fields
              }

              this.logger.debug(
                `Clearing reference fields for ${sr.resourceId}: ${Object.keys(emptyFields).join(', ')}`,
              );

              await this.shopifyApiService.updateMetaobject(
                credentials,
                sr.externalId,
                emptyFields,
              );

              // Small delay to ensure Shopify processes the clear
              await new Promise((resolve) => setTimeout(resolve, 100));
            } catch (clearError) {
              this.logger.warn(
                `Failed to clear reference fields for ${sr.resourceId}: ${getErrorMessage(clearError)}`,
              );
              // Continue with rebuild anyway
            }
          }

          // Force rebuild relationships
          await this.relationshipBuilder.buildRelationships(
            tenantId,
            provider,
            resType,
            sr.resourceId,
            sr.targetType,
            credentials,
            referenceFields,
            sourceData,
          );

          // Check final status
          const updatedSr = await this.prisma.syncResource.findUnique({
            where: { id: sr.id },
          });

          if (updatedSr?.syncStage === 'complete') {
            succeeded++;
          } else {
            stillPending++;
          }
        } catch (error) {
          this.logger.error(
            `Failed to rebuild relationships for ${resType}:${sr.resourceId} (targetType=${sr.targetType}): ${getErrorMessage(error)}`,
          );
          failed++;
        }
      }
    }

    this.logger.log(
      `Force rebuild complete: ${succeeded} succeeded, ${stillPending} still pending, ${failed} failed, ${skipped} skipped`,
    );

    return {
      total: syncResources.length,
      succeeded,
      stillPending,
      failed,
      skipped,
    };
  }
}
