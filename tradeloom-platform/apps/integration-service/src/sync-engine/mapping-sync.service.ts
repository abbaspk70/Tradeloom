import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  SyncEvent,
  EntitySyncEvent,
  ServiceSyncEvent,
  NodeSyncEvent,
  compareServicesForSync,
} from '@app/shared';
import type { OrderedService } from '@app/shared';
import { getErrorMessage, PrismaService } from '@app/shared';
import { ProviderRegistry } from '../providers/provider.registry';
import { IntegrationLogService } from '../logs/integration-log.service';
import type { ShopifyCredentials } from '../providers/shopify/shopify-api.service';
import { ShopifySyncTarget } from '../providers/shopify/shopify-sync-target';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { CollectionRuleResolverService } from '../collection-rules/collection-rule-resolver.service';
import { isPendingReference } from '../providers/shopify/shopify.adapter';
import type { Provider } from '@app/shared';

interface ConnectionToSync {
  id: string;
  provider: Provider;
  credentials: unknown;
}

interface MappingSetToSync {
  id: string;
  targetType: string;
  targetSubtype: string | null;
  nodeTypeFilter: string[];
  fieldMappings: Array<{
    internalField: string;
    externalField: string;
    transformer: string;
    config: unknown;
    enabled: boolean;
  }>;
}

interface FieldMappingToSync {
  id: string;
  internalField: string;
  externalField: string;
  transformer: string;
  config?: Record<string, unknown>;
  enabled: boolean;
}

interface TransformResult {
  data: Record<string, unknown>;
  errors: string[];
}

interface SyncResourceState {
  id: string;
  externalId: string | null;
  externalHandle: string | null;
}

interface ProviderSyncResult {
  externalId: string | null;
  externalHandle: string | null;
}

/**
 * Syncs one resource to one mapping set's target: prepares the data, transforms it
 * with the provider adapter, records the SyncResource and calls the provider. A
 * failure is recorded on the SyncResource and thrown for the processor to collect.
 */
@Injectable()
export class MappingSyncService {
  private readonly logger = new Logger(MappingSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly providerRegistry: ProviderRegistry,
    private readonly integrationLogService: IntegrationLogService,
    private readonly shopifySyncTarget: ShopifySyncTarget,
    private readonly fieldMappingFilter: FieldMappingFilterService,
    private readonly collectionRuleResolver: CollectionRuleResolverService,
  ) {}

  /**
   * Extract the resource type key from event data
   * This is used to look up sync_target_configs for templateSuffix
   */
  private getResourceTypeKey(event: SyncEvent): string | null {
    if (!event.data) return null;

    switch (event.resourceType) {
      case 'entity': {
        const entityData = event.data as EntitySyncEvent['data'];
        return entityData?.entityType?.key || null;
      }
      case 'node': {
        const nodeData = event.data as NodeSyncEvent['data'];
        return nodeData?.nodeType?.key || null;
      }
      case 'service': {
        const serviceData = event.data as ServiceSyncEvent['data'];
        return serviceData?.serviceTemplate?.key || null;
      }
      default:
        return null;
    }
  }

  /**
   * Prepare node data with or without services based on nodeTypeFilter
   *
   * For NODE sync events:
   * - If nodeTypeFilter is empty → include services (applies to all node types)
   * - If nodeTypeFilter contains the node's type → include services
   * - If nodeTypeFilter does NOT contain the node's type → exclude services
   */
  private prepareNodeDataForSync(
    event: SyncEvent,
    nodeTypeFilter: string[],
  ): Record<string, unknown> {
    const data = event.data as Record<string, unknown>;

    // Only apply service filtering for node resource type
    if (event.resourceType !== 'node') {
      return data;
    }

    const nodeData = data as NodeSyncEvent['data'];
    const nodeTypeKey = nodeData?.nodeType?.key;

    // Deep clone the data to avoid mutating the original
    const preparedData = JSON.parse(JSON.stringify(data)) as Record<
      string,
      unknown
    >;

    // Check if we should include services based on nodeTypeFilter
    const hasFilter = nodeTypeFilter && nodeTypeFilter.length > 0;
    const shouldIncludeServices =
      !hasFilter || (nodeTypeKey && nodeTypeFilter.includes(nodeTypeKey));

    if (!shouldIncludeServices) {
      // Node type doesn't match filter - remove services from entity data
      this.logger.log(
        `Node ${event.resourceId} (type: ${nodeTypeKey}): Excluding services - doesn't match nodeTypeFilter [${nodeTypeFilter.join(', ')}]`,
      );
      if (preparedData.entity && typeof preparedData.entity === 'object') {
        const entity = preparedData.entity as Record<string, unknown>;
        delete entity.services;
      }
      return preparedData;
    }

    // Services should be included - sort them by:
    // 1. serviceTemplate.position descending (primary)
    // 2. variant option position from variantSchema.options[variantKey].position descending (secondary)
    if (preparedData.entity && typeof preparedData.entity === 'object') {
      const entity = preparedData.entity as Record<string, unknown>;
      if (Array.isArray(entity.services) && entity.services.length > 0) {
        (entity.services as OrderedService[]).sort(compareServicesForSync);
        this.logger.debug(
          `Node ${event.resourceId}: Sorted ${entity.services.length} services by serviceTemplate.position and variant option position (desc)`,
        );
      }
    }

    this.logger.debug(
      `Node ${event.resourceId} (type: ${nodeTypeKey}): Including services${hasFilter ? ` - matches nodeTypeFilter [${nodeTypeFilter.join(', ')}]` : ' - no nodeTypeFilter set'}`,
    );

    return preparedData;
  }

  /**
   * Execute mapping and sync for a specific mapping set
   */
  async executeMappingSync(
    event: SyncEvent,
    connection: ConnectionToSync,
    mappingSet: MappingSetToSync,
  ): Promise<void> {
    if (!event.data) {
      this.logger.warn(
        `No data in event for ${event.resourceType}/${event.resourceId}`,
      );
      return;
    }

    if (
      mappingSet.targetType === 'collection' &&
      !(await this.mayCreateCollection(event, connection.provider))
    ) {
      this.logger.debug(
        `No collection for ${event.resourceType} ${event.resourceId}: its type has no collection rule template`,
      );
      return;
    }

    // Prepare data - for node syncs, conditionally include services based on nodeTypeFilter
    const preparedData = this.prepareNodeDataForSync(
      event,
      mappingSet.nodeTypeFilter,
    );
    // Part of a two-stage sync operation, or null
    const syncStage = event.metadata?.syncStage || null;
    const fieldMappings = this.fieldMappingsForStage(mappingSet, syncStage);
    const resourceTypeKey = this.getResourceTypeKey(event);
    const templateSuffix = await this.findTemplateSuffix(
      event,
      connection,
      mappingSet,
      resourceTypeKey,
    );

    // Update or create sync resource (before the transform: an image upload in it
    // can fail, and a failed record is what a retry looks for)
    const syncResource = await this.upsertSyncResource(
      event,
      connection,
      mappingSet,
    );

    let transformedData: TransformResult | undefined;
    let syncResult: ProviderSyncResult;
    try {
      transformedData = await this.transform(
        event,
        connection,
        preparedData,
        fieldMappings,
      );
      // Call the provider API to sync the data
      syncResult = await this.syncToProviderApi(
        connection.provider,
        connection.credentials,
        mappingSet.targetType,
        mappingSet.targetSubtype,
        transformedData.data,
        syncResource.externalId,
        preparedData,
        templateSuffix,
        {
          tenantId: event.tenantId,
          syncResourceId: syncResource.id,
          resourceType: event.resourceType,
          resourceTypeKey: resourceTypeKey || '',
        },
        fieldMappings, // Pass field mappings for metafield type resolution
      );
    } catch (apiError) {
      await this.recordFailure(
        event,
        connection,
        mappingSet,
        syncResource.id,
        transformedData,
        apiError,
      );
      throw apiError;
    }

    await this.recordResult(
      event,
      connection,
      mappingSet,
      syncResource,
      transformedData,
      syncResult,
      templateSuffix,
      syncStage,
    );
    // Bulk progress is reported once per job (processSyncJob), not per mapping set:
    // a resource can have several target types (e.g. metaobject + collection).
  }

  // Stage 1 of a bulk sync sends data fields only, Stage 2 reference fields only
  private fieldMappingsForStage(
    mappingSet: MappingSetToSync,
    syncStage: string | null,
  ): FieldMappingToSync[] {
    let fieldMappingsToUse: FieldMappingToSync[] = mappingSet.fieldMappings.map(
      (fm) => ({
        id: fm.internalField, // Add id for filtering
        internalField: fm.internalField,
        externalField: fm.externalField,
        transformer: fm.transformer,
        config: (fm.config as Record<string, unknown> | null) ?? undefined,
        enabled: fm.enabled,
      }),
    );

    // Filter field mappings based on sync stage
    if (syncStage === 'stage1_creation') {
      // Stage 1: Only data fields (no shopify_reference_gid)
      const { dataFields } =
        this.fieldMappingFilter.splitFieldMappings(fieldMappingsToUse);
      fieldMappingsToUse = dataFields;
      this.logger.debug(
        `Stage 1: Using ${fieldMappingsToUse.length} data fields (excluding reference fields)`,
      );
    } else if (syncStage === 'stage2_relationships') {
      // Stage 2: Only reference fields (shopify_reference_gid)
      const { referenceFields } =
        this.fieldMappingFilter.splitFieldMappings(fieldMappingsToUse);
      fieldMappingsToUse = referenceFields;
      this.logger.debug(
        `Stage 2: Using ${fieldMappingsToUse.length} reference fields only`,
      );
    }
    // else: No stage specified - use all fields (backward compatible with non-bulk syncs)
    return fieldMappingsToUse;
  }

  // The sync_target_config's templateSuffix for this resource type key, if any
  private async findTemplateSuffix(
    event: SyncEvent,
    connection: ConnectionToSync,
    mappingSet: MappingSetToSync,
    resourceTypeKey: string | null,
  ): Promise<string | null> {
    // Look up sync_target_config to get templateSuffix
    let templateSuffix: string | null = null;
    if (resourceTypeKey) {
      const syncTargetConfig = await this.prisma.syncTargetConfig.findFirst({
        where: {
          tenantId: event.tenantId,
          provider: connection.provider,
          resourceType: event.resourceType,
          resourceTypeKey: resourceTypeKey,
          targetType: mappingSet.targetType,
        },
      });

      if (syncTargetConfig?.templateSuffix) {
        templateSuffix = syncTargetConfig.templateSuffix;
        this.logger.debug(
          `Found templateSuffix "${templateSuffix}" for ${connection.provider}/${event.resourceType}/${resourceTypeKey}`,
        );
      }
    }
    return templateSuffix;
  }

  private async transform(
    event: SyncEvent,
    connection: ConnectionToSync,
    preparedData: Record<string, unknown>,
    fieldMappings: FieldMappingToSync[],
  ): Promise<TransformResult> {
    // Use async transformation for Shopify (supports image upload and other async operations)
    if (connection.provider === 'shopify') {
      return this.providerRegistry.transformRecordAsync(
        connection.provider,
        preparedData,
        fieldMappings,
        event.tenantId,
        connection.credentials as ShopifyCredentials,
      );
    }
    // Use synchronous transformation for other providers
    return this.providerRegistry.transformRecord(
      connection.provider,
      preparedData,
      fieldMappings,
    );
  }

  private async recordFailure(
    event: SyncEvent,
    connection: ConnectionToSync,
    mappingSet: MappingSetToSync,
    syncResourceId: string,
    transformedData: TransformResult | undefined,
    apiError: unknown,
  ): Promise<void> {
    // Mark the SyncResource as failed, with the reason, so its status reflects
    // reality (and a retry finds it). Without this it stays 'syncing'.
    await this.prisma.syncResource
      .update({
        where: { id: syncResourceId },
        data: {
          syncStatus: 'failed',
          errorMessage: getErrorMessage(apiError),
        },
      })
      .catch((updateErr) => {
        this.logger.error(
          `Failed to mark sync resource ${syncResourceId} as failed: ${getErrorMessage(updateErr)}`,
        );
      });

    // Log the API error
    await this.integrationLogService.create(event.tenantId, {
      provider: connection.provider,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      level: 'error',
      message: `API sync failed: ${getErrorMessage(apiError)}`,
      payload: {
        targetSubtype: mappingSet.targetSubtype,
        transformedData,
        error: String(apiError),
      },
    });
  }

  private async recordResult(
    event: SyncEvent,
    connection: ConnectionToSync,
    mappingSet: MappingSetToSync,
    syncResource: SyncResourceState,
    transformedData: TransformResult,
    syncResult: ProviderSyncResult,
    templateSuffix: string | null,
    syncStage: string | null,
  ): Promise<void> {
    const fieldErrors = await this.logFieldErrors(
      event,
      connection,
      mappingSet,
      transformedData,
    );
    if (
      await this.recordSkipped(
        event,
        connection,
        mappingSet,
        syncResource,
        syncResult,
        templateSuffix,
      )
    ) {
      return;
    }
    await this.recordSynced(
      event,
      connection,
      mappingSet,
      syncResource,
      transformedData,
      syncResult,
      templateSuffix,
      syncStage,
      fieldErrors,
    );
  }

  // The fields left out of the write, logged as a warning; null when none
  private async logFieldErrors(
    event: SyncEvent,
    connection: ConnectionToSync,
    mappingSet: MappingSetToSync,
    transformedData: TransformResult,
  ): Promise<string | null> {
    // Fields that could not be transformed (e.g. an image that would not upload) were
    // left out of the write; the rest synced. References to records with no Shopify
    // object yet are not failures: the write is repeated when the object appears
    const failedFields = transformedData.errors.filter(
      (error) => !isPendingReference(error),
    );
    const fieldErrors = failedFields.length ? failedFields.join('; ') : null;
    if (fieldErrors) {
      await this.integrationLogService.create(event.tenantId, {
        provider: connection.provider,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        level: 'warning',
        message: `Synced ${mappingSet.targetType} without some fields: ${fieldErrors}`,
        payload: { targetSubtype: mappingSet.targetSubtype },
      });
    }
    return fieldErrors;
  }

  // True when nothing exists in the provider, so the record is skipped, not synced
  private async recordSkipped(
    event: SyncEvent,
    connection: ConnectionToSync,
    mappingSet: MappingSetToSync,
    syncResource: SyncResourceState,
    syncResult: ProviderSyncResult,
    templateSuffix: string | null,
  ): Promise<boolean> {
    // No provider record exists (no collection rule template, or a target type the
    // provider does not implement yet): not synced, and not listed as synced
    if (!syncResult.externalId && !syncResource.externalId) {
      await this.prisma.syncResource.update({
        where: { id: syncResource.id },
        data: { syncStatus: 'skipped', lastSyncedAt: new Date() },
      });
      await this.integrationLogService.create(event.tenantId, {
        provider: connection.provider,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        level: 'info',
        message: `Skipped ${mappingSet.targetType}: nothing was created in ${connection.provider}`,
        payload: { targetSubtype: mappingSet.targetSubtype, templateSuffix },
      });
      return true;
    }
    return false;
  }

  private async recordSynced(
    event: SyncEvent,
    connection: ConnectionToSync,
    mappingSet: MappingSetToSync,
    syncResource: SyncResourceState,
    transformedData: TransformResult,
    syncResult: ProviderSyncResult,
    templateSuffix: string | null,
    syncStage: string | null,
    fieldErrors: string | null,
  ): Promise<void> {
    // Log success
    await this.integrationLogService.create(event.tenantId, {
      provider: connection.provider,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      level: 'info',
      message: `Synced ${event.action} to ${mappingSet.targetType}`,
      payload: {
        targetSubtype: mappingSet.targetSubtype,
        transformedData,
        externalId: syncResult.externalId,
        externalHandle: syncResult.externalHandle,
        templateSuffix,
      },
    });

    // Update sync resource status with external ID, handle, and stage tracking
    const updateData: Prisma.SyncResourceUpdateInput = {
      syncStatus: 'synced',
      errorMessage: fieldErrors,
      lastSyncedAt: new Date(),
      externalId: syncResult.externalId || syncResource.externalId,
      externalHandle: syncResult.externalHandle || syncResource.externalHandle,
    };

    // Add stage tracking if this is part of two-stage sync
    if (syncStage === 'stage1_creation') {
      updateData.creationSyncedAt = new Date();
      updateData.syncStage = 'created'; // Stage 1 complete, Stage 2 pending
      this.logger.log(
        `Stage 1 complete for ${event.resourceType}:${event.resourceId}`,
      );
    } else if (syncStage === 'stage2_relationships') {
      updateData.relationshipsSyncedAt = new Date();
      updateData.syncStage = 'complete'; // Both stages complete
      this.logger.log(
        `Stage 2 complete for ${event.resourceType}:${event.resourceId}`,
      );
    }

    await this.prisma.syncResource.update({
      where: { id: syncResource.id },
      data: updateData,
    });
  }

  /**
   * Call the provider's API to sync data
   */
  private async syncToProviderApi(
    provider: Provider,
    credentials: unknown,
    targetType: string,
    targetSubtype: string | null,
    transformedData: Record<string, unknown>,
    existingExternalId: string | null,
    sourceData: Record<string, unknown>,
    templateSuffix?: string | null,
    ruleContext?: {
      tenantId: string;
      syncResourceId: string;
      resourceType: string;
      resourceTypeKey: string;
    },
    fieldMappings?: Array<{
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
    }>,
  ): Promise<{ externalId: string | null; externalHandle: string | null }> {
    if (provider === 'shopify') {
      return this.shopifySyncTarget.syncToShopify(
        credentials as ShopifyCredentials,
        targetType,
        targetSubtype,
        transformedData,
        existingExternalId,
        sourceData,
        templateSuffix,
        provider,
        ruleContext,
        fieldMappings,
      );
    }

    // For other providers, just log and return null
    this.logger.log(`Sync to ${provider}/${targetType} not yet implemented`);
    return { externalId: null, externalHandle: null };
  }

  /**
   * Create or update sync resource record
   * Uses atomic upsert to prevent race conditions with unique constraint
   */
  /**
   * A collection is only made for a resource type with a collection rule template
   * (product nodes on phoneneed.se). A resource synced to a collection before keeps
   * syncing, so its collection and any per-resource rule override stay in step.
   * Other types are not attempted and leave no SyncResource row.
   */
  private async mayCreateCollection(
    event: SyncEvent,
    provider: Provider,
  ): Promise<boolean> {
    const existing = await this.prisma.syncResource.findUnique({
      where: {
        tenantId_provider_resourceType_resourceId_targetType: {
          tenantId: event.tenantId,
          provider,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          targetType: 'collection',
        },
      },
      select: { id: true },
    });
    if (existing) return true;
    const resourceTypeKey = this.getResourceTypeKey(event);
    return (
      !!resourceTypeKey &&
      this.collectionRuleResolver.hasActiveTemplate(
        event.tenantId,
        provider,
        event.resourceType,
        resourceTypeKey,
      )
    );
  }

  private async upsertSyncResource(
    event: SyncEvent,
    connection: { id: string; provider: Provider },
    mappingSet: { targetType: string },
  ) {
    return this.prisma.syncResource.upsert({
      where: {
        tenantId_provider_resourceType_resourceId_targetType: {
          tenantId: event.tenantId,
          provider: connection.provider,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          targetType: mappingSet.targetType,
        },
      },
      update: {
        syncStatus: 'syncing',
        // Clear error message when re-syncing
        errorMessage: null,
      },
      create: {
        tenantId: event.tenantId,
        provider: connection.provider,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        targetType: mappingSet.targetType,
        syncStatus: 'syncing',
      },
    });
  }
}
