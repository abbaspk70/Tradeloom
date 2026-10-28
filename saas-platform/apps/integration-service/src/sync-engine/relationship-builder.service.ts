import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import { Prisma } from '@prisma/client';
import {
  ShopifyApiService,
  ShopifyCredentials,
} from '../providers/shopify/shopify-api.service';
import { SyncResourceService } from '../sync-resources/sync-resource.service';
import { ProviderRegistry } from '../providers/provider.registry';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';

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
    provider: string,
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
                  : String(fieldValue);
              } else if (Array.isArray(fieldValue)) {
                type = 'list.single_line_text_field';
                value = JSON.stringify(fieldValue);
              } else {
                type = 'single_line_text_field';
                value = String(fieldValue);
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
      const hasMissingReferences = transformResult.errors.some((err) =>
        err.includes('not been synced yet'),
      );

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
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';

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
        syncStatus: { notIn: ['deleted', 'unsyncing'] },
        externalId: { not: null }, // Must have been synced in Stage 1
      },
    });

    this.logger.log(
      `Found ${syncResources.length} resources ready for Stage 2`,
    );

    // Process each resource (can be parallel, but keep sequential for simpler error handling)
    let completed = 0;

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
          completed++;
          continue;
        }

        // Fetch source data
        const sourceData = await this.fetchSourceData(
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

        completed++;

        // Update operation progress
        await this.prisma.bulkSyncOperation.update({
          where: { id: operationId },
          data: { stage2Completed: completed },
        });
      } catch (error) {
        this.logger.error(
          `Failed to build relationships for ${sr.resourceId} (targetType=${sr.targetType}): ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
        // Continue with other resources
      }
    }

    // Mark Stage 2 complete
    await this.completeStage2(operationId);
  }

  /**
   * Fetch source data for a resource
   */
  private async fetchSourceData(
    tenantId: string,
    resourceType: string,
    resourceId: string,
  ): Promise<Record<string, unknown>> {
    if (resourceType === 'entity') {
      const entity = await this.prisma.entity.findUnique({
        where: { id: resourceId },
        include: {
          entityType: true,
          parent: true,
          children: {
            select: { id: true, name: true, slug: true, position: true },
            orderBy: { position: 'desc' },
          },
          nodes: {
            select: {
              id: true,
              name: true,
              slug: true,
              position: true,
              nodeGroup: { select: { id: true, name: true, position: true } },
            },
            orderBy: { nodeGroup: { position: 'desc' } },
          },
        },
      });

      if (!entity) {
        throw new Error(`Entity ${resourceId} not found`);
      }

      return entity as unknown as Record<string, unknown>;
    } else if (resourceType === 'node') {
      const node = await this.prisma.node.findUnique({
        where: { id: resourceId },
        include: {
          nodeType: true,
          nodeGroup: true,
          parent: true,
          children: {
            select: { id: true, name: true, slug: true, position: true },
            orderBy: { position: 'desc' },
          },
          entity: {
            include: {
              entityType: true,
              services: {
                include: {
                  serviceTemplate: true,
                  entityVariant: true,
                },
              },
            },
          },
        },
      });

      if (!node) {
        throw new Error(`Node ${resourceId} not found`);
      }

      // Sort services by:
      // 1. serviceTemplate.position descending (primary)
      // 2. variant option position from variantSchema.options[variantKey].position descending (secondary)
      if (node.entity?.services && Array.isArray(node.entity.services)) {
        node.entity.services.sort((a, b) => {
          // Primary sort: serviceTemplate.position
          const templatePosA = a.serviceTemplate?.position ?? 0;
          const templatePosB = b.serviceTemplate?.position ?? 0;
          if (templatePosB !== templatePosA) {
            return templatePosB - templatePosA; // Descending order
          }

          // Secondary sort: variant option position
          const variantPosA = this.getVariantOptionPosition(
            a.variantKey,
            a.serviceTemplate?.variantSchema,
          );
          const variantPosB = this.getVariantOptionPosition(
            b.variantKey,
            b.serviceTemplate?.variantSchema,
          );
          return variantPosB - variantPosA; // Descending order
        });
      }

      // Fetch related nodes (same entityId + nodeGroupId, excluding current node)
      let relatedNodes: {
        id: string;
        name: string;
        slug: string;
        title: string | null;
        shortDescription: string | null;
        image: string | null;
        isActive: boolean;
        isPrimary: boolean;
        nodeType: { key: string; label: string } | null;
      }[] = [];

      if (node.entityId && node.nodeGroupId) {
        relatedNodes = await this.prisma.node.findMany({
          where: {
            tenantId,
            entityId: node.entityId,
            nodeGroupId: node.nodeGroupId,
            id: { not: resourceId },
          },
          select: {
            id: true,
            name: true,
            slug: true,
            title: true,
            shortDescription: true,
            image: true,
            isActive: true,
            isPrimary: true,
            nodeType: { select: { key: true, label: true } },
          },
          orderBy: { position: 'desc' },
        });
      }

      return { ...node, relatedNodes } as unknown as Record<string, unknown>;
    } else if (resourceType === 'service') {
      const service = await this.prisma.service.findUnique({
        where: { id: resourceId },
        include: {
          serviceTemplate: true,
          entity: true,
          entityVariant: true,
        },
      });

      if (!service) {
        throw new Error(`Service ${resourceId} not found`);
      }

      // Add computed variantLabel field
      const variantLabel = this.getVariantLabel(
        service.variantKey,
        service.serviceTemplate?.variantSchema,
      );

      // Fetch related services (same entity + same entityVariant, excluding current)
      const relatedServicesRaw = await this.prisma.service.findMany({
        where: {
          tenantId,
          entityId: service.entityId,
          entityVariantId: service.entityVariantId ?? null,
          id: { not: service.id },
        },
        select: {
          id: true,
          name: true,
          slug: true,
          sku: true,
          variantKey: true,
          price: true,
          currency: true,
          image: true,
          isActive: true,
          serviceTemplate: {
            select: {
              id: true,
              key: true,
              name: true,
              position: true,
              variantSchema: true,
            },
          },
        },
      });

      // Sort by serviceTemplate.position desc, then variant option position desc
      relatedServicesRaw.sort((a, b) => {
        const templatePosA = a.serviceTemplate?.position ?? 0;
        const templatePosB = b.serviceTemplate?.position ?? 0;
        if (templatePosB !== templatePosA) {
          return templatePosB - templatePosA;
        }
        const variantPosA = this.getVariantOptionPosition(
          a.variantKey,
          a.serviceTemplate?.variantSchema,
        );
        const variantPosB = this.getVariantOptionPosition(
          b.variantKey,
          b.serviceTemplate?.variantSchema,
        );
        return variantPosB - variantPosA;
      });

      const relatedServices = relatedServicesRaw.map((s) => ({
        ...s,
        price: s.price ? Number(s.price) : null,
      }));

      return {
        ...service,
        variantLabel,
        relatedServices,
      } as unknown as Record<string, unknown>;
    }

    throw new Error(`Unknown resource type: ${resourceType}`);
  }

  /**
   * Mark Stage 2 as complete and retry any pending relationships from all resource types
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

    // First, mark this operation as complete
    await this.prisma.bulkSyncOperation.update({
      where: { id: operationId },
      data: {
        currentStage: 'complete',
        stage2Status: 'completed',
        stage2CompletedAt: new Date(),
        completedAt: new Date(),
      },
    });

    // Then, retry pending relationships for ALL resource types
    // This resolves cross-resource references that weren't available during initial Stage 2
    this.logger.log(
      `Stage 2 complete for ${operation.resourceType}. Retrying any pending relationships across all resource types...`,
    );

    try {
      const retryResult = await this.retryAllPendingRelationships(
        operation.tenantId,
        operation.provider,
      );

      if (retryResult.succeeded > 0 || retryResult.stillPending > 0) {
        this.logger.log(
          `Cross-resource relationship retry: ${retryResult.succeeded} resolved, ${retryResult.stillPending} still pending`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Failed to retry pending relationships: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      // Don't fail the operation - the main sync is complete
    }

    this.logger.log(`Stage 2 completed for operation ${operationId}`);
  }

  /**
   * Retry building relationships for a specific resource
   *
   * Useful when Stage 2 failed for a resource and needs to be retried
   */
  async retryRelationships(
    tenantId: string,
    provider: string,
    resourceType: string,
    resourceId: string,
  ): Promise<void> {
    this.logger.log(`Retrying relationships for ${resourceType}:${resourceId}`);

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

    // Get ALL sync resources for this resource (one per targetType)
    const syncResources = await this.prisma.syncResource.findMany({
      where: {
        tenantId,
        provider,
        resourceType,
        resourceId,
        externalId: { not: null },
      },
    });

    if (syncResources.length === 0) {
      throw new Error(
        `Sync resource not found for ${resourceType}:${resourceId}`,
      );
    }

    // Fetch source data once (shared across all targetTypes)
    const sourceData = await this.fetchSourceData(
      tenantId,
      resourceType,
      resourceId,
    );

    // Process each targetType separately
    for (const sr of syncResources) {
      // Get mapping set that matches both resourceType AND targetType
      const mappingSet = await this.prisma.mappingSet.findFirst({
        where: {
          tenantId,
          provider,
          resourceType,
          targetType: sr.targetType,
          isActive: true,
        },
        include: {
          fieldMappings: true,
        },
      });

      if (!mappingSet) {
        this.logger.warn(
          `No mapping set found for ${resourceType}/${sr.targetType} on ${provider}, skipping`,
        );
        continue;
      }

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

      await this.buildRelationships(
        tenantId,
        provider,
        resourceType,
        resourceId,
        sr.targetType,
        credentials,
        referenceFields,
        sourceData,
      );

      this.logger.log(
        `Successfully retried relationships for ${resourceType}:${resourceId} (targetType: ${sr.targetType})`,
      );
    }
  }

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
    provider: string,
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
        syncStatus: { notIn: ['deleted', 'unsyncing'] },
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

        // Fetch source data
        const sourceData = await this.fetchSourceData(
          tenantId,
          sr.resourceType,
          sr.resourceId,
        );

        // Try building relationships
        await this.buildRelationships(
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
          `Failed to retry relationships for ${sr.resourceType}:${sr.resourceId} (targetType=${sr.targetType}): ${error instanceof Error ? error.message : 'Unknown error'}`,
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
    provider: string,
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
      syncStatus: { notIn: ['deleted', 'unsyncing'] },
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

          // Fetch source data
          const sourceData = await this.fetchSourceData(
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
                `Failed to clear reference fields for ${sr.resourceId}: ${clearError instanceof Error ? clearError.message : 'Unknown error'}`,
              );
              // Continue with rebuild anyway
            }
          }

          // Force rebuild relationships
          await this.buildRelationships(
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
            `Failed to rebuild relationships for ${resType}:${sr.resourceId} (targetType=${sr.targetType}): ${error instanceof Error ? error.message : 'Unknown error'}`,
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

  /**
   * Extract variant label from variantSchema.options using variantKey.
   * Supports both array format: [{ key: "k1", label: "L1" }]
   * and object format: { k1: { label: "L1" } } or { k1: { Label: "L1" } }
   */
  private getVariantLabel(
    variantKey: string | null | undefined,
    variantSchema: unknown,
  ): string {
    if (!variantKey) return '';

    const schema = variantSchema as
      | {
          options?:
            | Array<{ key: string; label?: string }>
            | Record<string, { label?: string; Label?: string }>;
        }
      | null
      | undefined;

    if (!schema?.options) return variantKey;

    // Handle array format: [{ key: "k1", label: "L1" }]
    if (Array.isArray(schema.options)) {
      const option = schema.options.find((opt) => opt.key === variantKey);
      return option?.label || variantKey;
    }

    // Handle object format: { k1: { label: "L1" } } or { k1: { Label: "L1" } }
    if (typeof schema.options === 'object') {
      const option = schema.options[variantKey];
      return option?.label || option?.Label || variantKey;
    }

    return variantKey;
  }

  /**
   * Extract variant option position from variantSchema.options using variantKey.
   * Supports both array format: [{ key: "k1", position: 1 }]
   * and object format: { k1: { position: 1 } }
   *
   * @returns Position number, or 0 if not found
   */
  private getVariantOptionPosition(
    variantKey: string | null | undefined,
    variantSchema: unknown,
  ): number {
    if (!variantKey) return 0;

    const schema = variantSchema as
      | {
          options?:
            | Array<{ key: string; position?: number }>
            | Record<string, { position?: number }>;
        }
      | null
      | undefined;

    if (!schema?.options) return 0;

    // Handle array format: [{ key: "k1", position: 1 }]
    if (Array.isArray(schema.options)) {
      const option = schema.options.find((opt) => opt.key === variantKey);
      return option?.position ?? 0;
    }

    // Handle object format: { k1: { position: 1 } }
    if (typeof schema.options === 'object') {
      const option = schema.options[variantKey];
      return option?.position ?? 0;
    }

    return 0;
  }
}
