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
import type { Provider } from '@app/shared';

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
   * Fetch source data for a resource
   */
  // Public for RelationshipRetryService until one source-data loader replaces it
  async fetchSourceData(
    tenantId: string,
    resourceType: string,
    resourceId: string,
  ): Promise<Record<string, unknown>> {
    if (resourceType === 'entity') {
      const entity = await this.prisma.entity.findFirst({
        where: { id: resourceId, tenantId },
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

      return entity;
    } else if (resourceType === 'node') {
      const node = await this.prisma.node.findFirst({
        where: { id: resourceId, tenantId },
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

      return { ...node, relatedNodes };
    } else if (resourceType === 'service') {
      const service = await this.prisma.service.findFirst({
        where: { id: resourceId, tenantId },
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

      return { ...service, variantLabel, relatedServices };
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
