import { Injectable, Logger } from '@nestjs/common';
import { toText, getErrorMessage, PrismaService } from '@app/shared';
import { Prisma } from '@prisma/client';
import {
  ShopifyApiService,
  ShopifyCredentials,
} from '../providers/shopify/shopify-api.service';
import { SyncResourceService } from '../sync-resources/sync-resource.service';
import { ProviderRegistry } from '../providers/provider.registry';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import { SourceDataService } from '../source-data/source-data.service';
import type { Provider } from '@app/shared';
import { isPendingReference } from '../providers/shopify/shopify.adapter';

/**
 * Relationship Builder Service
 *
 * Handles Stage 2 of the two-stage sync process.
 * Updates synced resources with relationship fields after all resources
 * have been created in Stage 1.
 *
 * This approach allows bidirectional references (A↔B) to work correctly,
 * since all GIDs are available before building relationships.
 */
@Injectable()
export class RelationshipBuilderService {
  private readonly logger = new Logger(RelationshipBuilderService.name);

  constructor(
    private readonly connectionCredentials: ConnectionCredentialsService,
    private readonly prisma: PrismaService,
    private readonly shopifyApiService: ShopifyApiService,
    private readonly syncResourceService: SyncResourceService,
    private readonly providerRegistry: ProviderRegistry,
    private readonly fieldMappingFilter: FieldMappingFilterService,
    private readonly sourceData: SourceDataService,
  ) {}

  /**
   * Build relationships for a single resource (Stage 2)
   *
   * @param tenantId - Tenant ID
   * @param provider - Provider (e.g., 'shopify')
   * @param resourceType - Resource type ('entity', 'node', 'service')
   * @param resourceId - Internal resource ID
   * @param targetType - Shopify target type ('metaobject', 'collection', 'product')
   * @param credentials - Shopify credentials
   * @param referenceFields - Field mappings for shopify_reference_gid only
   * @param sourceData - Source data containing relationship IDs
   */
  async buildRelationships(
    tenantId: string,
    provider: Provider,
    resourceType: string,
    resourceId: string,
    targetType: string,
    credentials: ShopifyCredentials,
    referenceFields: Array<{
      id: string;
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }>,
    sourceData: Record<string, unknown>,
  ): Promise<void> {
    // 1. Get the resource's Shopify GID from Stage 1
    const syncResource = await this.syncResourceService.findByResource(
      tenantId,
      provider,
      resourceType,
      resourceId,
      targetType,
    );

    if (!syncResource?.externalId) {
      throw new Error(
        `Cannot build relationships: Resource ${resourceType}:${resourceId} not synced in Stage 1`,
      );
    }

    // Skip if no reference fields
    if (referenceFields.length === 0) {
      this.logger.debug(
        `No reference fields for ${resourceType}:${resourceId}, skipping Stage 2`,
      );
      await this.prisma.syncResource.update({
        where: { id: syncResource.id },
        data: {
          relationshipsSyncedAt: new Date(),
          syncStage: 'complete',
        },
      });
      return;
    }

    // Log the reference field mappings being processed
    this.logger.log(
      `Building relationships for ${resourceType}:${resourceId} (${syncResource.externalId})`,
    );
    this.logger.debug(
      `Reference field mappings: ${referenceFields.map((f) => `${f.internalField} → ${f.externalField}`).join(', ')}`,
    );

    try {
      // 2. Transform ONLY reference fields
      const transformResult = await this.providerRegistry.transformRecordAsync(
        provider,
        sourceData,
        referenceFields,
        tenantId,
        credentials,
      );

      if (transformResult.errors.length > 0) {
        this.logger.warn(
          `Relationship transformation warnings for ${resourceId}: ${transformResult.errors.join(', ')}`,
        );
      }

      // Log what we're about to update
      this.logger.debug(
        `Transformed reference fields for ${resourceId}: ${JSON.stringify(transformResult.data)}`,
      );

      // 3. Update Shopify resource with relationship fields
      // Skip update if no valid data to update (all fields had errors or empty values)
      const hasValidData =
        Object.keys(transformResult.data).length > 0 &&
        Object.values(transformResult.data).some(
          (v) =>
            v !== '' &&
            v !== null &&
            v !== undefined &&
            !(Array.isArray(v) && v.length === 0),
        );

      if (!hasValidData) {
        this.logger.debug(
          `No valid relationship data to update for ${resourceId}, skipping Shopify update`,
        );
      } else if (targetType === 'metaobject') {
        // Filter out 'metafields' key - metaobjects don't have metafields, they have custom fields
        // 'metafields' is for collections and products, not metaobjects
        const metaobjectData = { ...transformResult.data };
        delete metaobjectData['metafields'];

        // Re-check if there's still valid data after filtering
        const hasMetaobjectData =
          Object.keys(metaobjectData).length > 0 &&
          Object.values(metaobjectData).some(
            (v) =>
              v !== '' &&
              v !== null &&
              v !== undefined &&
              !(Array.isArray(v) && v.length === 0),
          );

        if (!hasMetaobjectData) {
          this.logger.debug(
            `No valid metaobject data to update for ${resourceId} after filtering metafields, skipping Shopify update`,
          );
        } else {
          const fieldsToUpdate = Object.keys(metaobjectData);
          this.logger.debug(
            `Updating metaobject ${syncResource.externalId} with fields: ${fieldsToUpdate.join(', ')}`,
          );
          try {
            await this.shopifyApiService.updateMetaobject(
              credentials,
              syncResource.externalId,
              metaobjectData,
            );
          } catch (shopifyError) {
            // Enhance the error message with the field names being updated
            const errorMessage =
              shopifyError instanceof Error
                ? shopifyError.message
                : 'Unknown error';
            const enhancedError = new Error(
              `${errorMessage}. Fields attempted: [${fieldsToUpdate.join(', ')}]. ` +
                `Check that your field mapping 'externalField' values match actual field names in your Shopify metaobject definition.`,
            );
            throw enhancedError;
          }
        }
      } else if (targetType === 'collection') {
        // Collections store reference fields as metafields (e.g. metafields.custom.related_articles).
        // Extract the nested metafields object from the transformed data and call updateCollection
        // with the resulting metafields array — mirroring what syncToShopify does in Stage 1.
        const metafieldsObj = transformResult.data['metafields'];
        if (metafieldsObj && typeof metafieldsObj === 'object') {
          const metafields: Array<{
            namespace: string;
            key: string;
            type: string;
            value: string;
          }> = [];

          for (const [namespace, namespaceObj] of Object.entries(
            metafieldsObj as Record<string, unknown>,
          )) {
            if (!namespaceObj || typeof namespaceObj !== 'object') continue;

            for (const [key, fieldValue] of Object.entries(
              namespaceObj as Record<string, unknown>,
            )) {
              if (
                fieldValue === null ||
                fieldValue === undefined ||
                fieldValue === ''
              )
                continue;

              const externalFieldPath = `metafields.${namespace}.${key}`;
              const fieldMapping = referenceFields.find(
                (fm) => fm.externalField === externalFieldPath,
              );

              let type: string;
              let value: string;

              if (fieldMapping?.transformer === 'shopify_reference_gid') {
                const config = fieldMapping.config as
                  { targetType?: string } | undefined;
                const refTargetType = config?.targetType;
                const isArray = Array.isArray(fieldValue);

                let baseType: string;
                switch (refTargetType) {
                  case 'metaobject':
                    baseType = 'metaobject_reference';
                    break;
                  case 'collection':
                    baseType = 'collection_reference';
                    break;
                  case 'product':
                    baseType = 'product_reference';
                    break;
                  default:
                    baseType = 'single_line_text_field';
                }

                type = isArray ? `list.${baseType}` : baseType;
                value = isArray
                  ? JSON.stringify(fieldValue)
                  : toText(fieldValue);
              } else if (Array.isArray(fieldValue)) {
                type = 'list.single_line_text_field';
                value = JSON.stringify(fieldValue);
              } else {
                type = 'single_line_text_field';
                value = toText(fieldValue);
              }

              metafields.push({ namespace, key, type, value });
            }
          }

          if (metafields.length > 0) {
            this.logger.log(
              `Updating collection ${syncResource.externalId} with ${metafields.length} reference metafield(s): ` +
                metafields.map((m) => `${m.namespace}.${m.key}`).join(', '),
            );
            await this.shopifyApiService.updateCollection(
              credentials,
              syncResource.externalId,
              { metafields },
            );
          } else {
            this.logger.debug(
              `No reference metafields to update for collection ${resourceId}`,
            );
          }
        } else {
          this.logger.debug(
            `No metafields in transformed reference data for collection ${resourceId}`,
          );
        }
      }

      // 4. Update sync resource status
      // Check if there are missing reference errors (cross-resource GIDs not yet available)
      const hasMissingReferences =
        transformResult.errors.some(isPendingReference);

      if (hasMissingReferences) {
        // Keep as pending for retry when other resource types are synced
        await this.prisma.syncResource.update({
          where: { id: syncResource.id },
          data: {
            relationshipErrors: transformResult.errors,
            syncStage: 'relationships_pending',
          },
        });

        this.logger.warn(
          `Relationships partially built for ${resourceType}:${resourceId} - some cross-resource references pending`,
        );
      } else {
        // All relationships built successfully
        await this.prisma.syncResource.update({
          where: { id: syncResource.id },
          data: {
            relationshipsSyncedAt: new Date(),
            syncStage: 'complete',
            relationshipErrors:
              transformResult.errors.length > 0
                ? transformResult.errors
                : Prisma.JsonNull,
          },
        });

        this.logger.log(
          `Successfully built relationships for ${resourceType}:${resourceId}`,
        );
      }
    } catch (error) {
      const errorMessage = getErrorMessage(error);

      this.logger.error(
        `Failed to build relationships for ${resourceId}: ${errorMessage}`,
      );

      // Update with error
      await this.prisma.syncResource.update({
        where: { id: syncResource.id },
        data: {
          relationshipErrors: [errorMessage],
          syncStage: 'relationships_pending', // Keep as pending for retry
        },
      });

      throw error;
    }
  }

  /**
   * Build relationships for all resources of a bulk sync operation (Stage 2)
   *
   * @param operationId - Bulk sync operation ID
   */
  async buildBulkRelationships(operationId: string): Promise<void> {
    const operation = await this.prisma.bulkSyncOperation.findUnique({
      where: { id: operationId },
    });

    if (!operation) {
      throw new Error(`Bulk sync operation ${operationId} not found`);
    }

    this.logger.log(
      `Starting Stage 2 (relationship building) for operation ${operationId}`,
    );

    // Get credentials
    const connection = await this.prisma.externalConnection.findFirst({
      where: {
        tenantId: operation.tenantId,
        provider: operation.provider,
        isActive: true,
      },
    });

    if (!connection) {
      throw new Error(
        `No active connection found for tenant ${operation.tenantId} and provider ${operation.provider}`,
      );
    }

    const credentials =
      this.connectionCredentials.read<ShopifyCredentials>(connection);

    // Get ALL mapping sets for reference fields (there may be multiple, e.g., collection + metaobject)
    const mappingSets = await this.prisma.mappingSet.findMany({
      where: {
        tenantId: operation.tenantId,
        provider: operation.provider,
        resourceType: operation.resourceType,
        isActive: true,
      },
      include: {
        fieldMappings: true,
      },
    });

    if (mappingSets.length === 0) {
      this.logger.warn(
        `No mapping sets found for ${operation.resourceType}, skipping Stage 2`,
      );
      await this.completeStage2(operationId);
      return;
    }

    this.logger.log(
      `Found ${mappingSets.length} mapping set(s) for ${operation.resourceType}: ${mappingSets.map((ms) => ms.targetType).join(', ')}`,
    );

    // Pre-process mapping sets to extract reference fields for each targetType
    const referenceFieldsByTargetType = new Map<
      string,
      Array<{
        id: string;
        internalField: string;
        externalField: string;
        transformer: string;
        config?: Record<string, unknown>;
        enabled: boolean;
      }>
    >();

    let hasAnyReferenceFields = false;
    for (const ms of mappingSets) {
      const normalizedMappings = ms.fieldMappings.map((fm) => ({
        id: fm.id,
        internalField: fm.internalField,
        externalField: fm.externalField,
        transformer: fm.transformer,
        config: (fm.config as Record<string, unknown> | null) ?? undefined,
        enabled: fm.enabled,
      }));

      const { referenceFields } =
        this.fieldMappingFilter.splitFieldMappings(normalizedMappings);
      referenceFieldsByTargetType.set(ms.targetType, referenceFields);

      if (referenceFields.length > 0) {
        hasAnyReferenceFields = true;
        this.logger.debug(
          `${ms.targetType} has ${referenceFields.length} reference field(s): ${referenceFields.map((f) => f.internalField).join(', ')}`,
        );
      }
    }

    if (!hasAnyReferenceFields) {
      this.logger.log(
        `No reference fields for any ${operation.resourceType} target types, skipping Stage 2`,
      );
      await this.completeStage2(operationId);
      return;
    }

    // Get all resources that completed Stage 1
    // Exclude deleted resources to prevent Stage 2 from running on unsynced resources
    const syncResources = await this.prisma.syncResource.findMany({
      where: {
        tenantId: operation.tenantId,
        provider: operation.provider,
        resourceType: operation.resourceType,
        syncStage: 'created', // Stage 1 complete, Stage 2 pending
        syncStatus: { notIn: ['deleted', 'unsyncing', 'delete_failed'] },
        externalId: { not: null }, // Must have been synced in Stage 1
      },
    });

    this.logger.log(
      `Found ${syncResources.length} resources ready for Stage 2`,
    );

    // Process each resource (can be parallel, but keep sequential for simpler error handling)

    for (const sr of syncResources) {
      try {
        // Get the reference fields for this SyncResource's targetType
        const referenceFields = referenceFieldsByTargetType.get(sr.targetType);

        if (!referenceFields || referenceFields.length === 0) {
          // No reference fields for this targetType, mark as complete
          this.logger.debug(
            `No reference fields for ${sr.targetType}, marking ${sr.resourceId} as complete`,
          );
          await this.prisma.syncResource.update({
            where: { id: sr.id },
            data: {
              relationshipsSyncedAt: new Date(),
              syncStage: 'complete',
              relationshipErrors: Prisma.JsonNull,
            },
          });
          await this.countStage2Progress(operationId);
          continue;
        }

        const sourceData = await this.sourceData.load(
          operation.tenantId,
          operation.resourceType,
          sr.resourceId,
        );

        // Build relationships using the correct reference fields for this targetType
        await this.buildRelationships(
          operation.tenantId,
          operation.provider,
          operation.resourceType,
          sr.resourceId,
          sr.targetType,
          credentials,
          referenceFields,
          sourceData,
        );

        await this.countStage2Progress(operationId);
      } catch (error) {
        this.logger.error(
          `Failed to build relationships for ${sr.resourceId} (targetType=${sr.targetType}): ${getErrorMessage(error)}`,
        );
        // Continue with other resources
      }
    }

    // Mark Stage 2 complete
    await this.completeStage2(operationId);
  }

  // Incremented, not set: a resumed Stage 2 only sees the resources still left
  private async countStage2Progress(operationId: string): Promise<void> {
    await this.prisma.bulkSyncOperation.update({
      where: { id: operationId },
      data: { stage2Completed: { increment: 1 } },
    });
  }

  /**
   * Mark Stage 2 as complete
   */
  private async completeStage2(operationId: string): Promise<void> {
    const operation = await this.prisma.bulkSyncOperation.findUnique({
      where: { id: operationId },
    });

    if (!operation) {
      this.logger.warn(
        `Operation ${operationId} not found during completeStage2`,
      );
      return;
    }

    // Pending relationships are retried by the Stage 2 job once this returns
    // (Stage2QueueService), so the builder does not depend on the retry service
    await this.prisma.bulkSyncOperation.update({
      where: { id: operationId },
      data: {
        currentStage: 'complete',
        stage2Status: 'completed',
        stage2CompletedAt: new Date(),
        completedAt: new Date(),
      },
    });

    this.logger.log(`Stage 2 completed for operation ${operationId}`);
  }
}
