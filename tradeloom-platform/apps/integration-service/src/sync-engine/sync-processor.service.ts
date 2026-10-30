import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { Worker, Job } from 'bullmq';
import { Prisma } from '@prisma/client';
import {
  toText,
  SYNC_QUEUES,
  DEAD_LETTER_QUEUE,
  REDIS_CONFIG,
  SyncEvent,
  EntitySyncEvent,
  ServiceSyncEvent,
  NodeSyncEvent,
  runInJobContext,
} from '@app/shared';
import { getErrorMessage, PrismaService } from '@app/shared';
import { MappingService } from '../mappings/mapping.service';
import { ProviderRegistry } from '../providers/provider.registry';
import { IntegrationLogService } from '../logs/integration-log.service';
import {
  ShopifyApiService,
  ShopifyCredentials,
} from '../providers/shopify/shopify-api.service';
import { CollectionRuleResolverService } from '../collection-rules/collection-rule-resolver.service';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { TwoStageSyncOrchestratorService } from '../sync-orchestrator/two-stage-sync-orchestrator.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { Provider } from '@app/shared';

/**
 * SyncProcessorService
 *
 * BullMQ worker that consumes sync events from queues.
 * Processes entity, service, and node sync events in real-time.
 */
// Fields read when ordering services inside node event data
type SortableService = {
  variantKey?: string | null;
  serviceTemplate?: { position?: number; variantSchema?: unknown } | null;
};

@Injectable()
export class SyncProcessorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SyncProcessorService.name);

  private entityWorker: Worker<SyncEvent>;
  private serviceWorker: Worker<SyncEvent>;
  private nodeWorker: Worker<SyncEvent>;
  private deadLetterWorker: Worker<SyncEvent>;

  constructor(
    private readonly connectionCredentials: ConnectionCredentialsService,
    private readonly prisma: PrismaService,
    private readonly mappingService: MappingService,
    private readonly providerRegistry: ProviderRegistry,
    private readonly integrationLogService: IntegrationLogService,
    private readonly shopifyApiService: ShopifyApiService,
    private readonly collectionRuleResolver: CollectionRuleResolverService,
    private readonly fieldMappingFilter: FieldMappingFilterService,
    private readonly twoStageSyncOrchestrator: TwoStageSyncOrchestratorService,
  ) {}

  onModuleInit() {
    const connection = {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    };

    // Configurable concurrency to prevent Shopify API rate limit errors during bulk syncs
    const concurrency = parseInt(process.env.SYNC_WORKER_CONCURRENCY || '2');
    this.logger.log(
      `Initializing sync workers with concurrency: ${concurrency}`,
    );

    // Create workers for each queue
    this.entityWorker = new Worker<SyncEvent>(
      SYNC_QUEUES.ENTITY,
      async (job) => runInJobContext(job.data, () => this.processSyncJob(job)),
      { connection, concurrency },
    );

    this.serviceWorker = new Worker<SyncEvent>(
      SYNC_QUEUES.SERVICE,
      async (job) => runInJobContext(job.data, () => this.processSyncJob(job)),
      { connection, concurrency },
    );

    this.nodeWorker = new Worker<SyncEvent>(
      SYNC_QUEUES.NODE,
      async (job) => runInJobContext(job.data, () => this.processSyncJob(job)),
      { connection, concurrency },
    );

    // Dead letter queue worker for monitoring/alerting
    this.deadLetterWorker = new Worker<SyncEvent>(
      DEAD_LETTER_QUEUE,
      async (job) =>
        runInJobContext(job.data, () => this.processDeadLetterJob(job)),
      { connection, concurrency: 1 },
    );

    // Set up event handlers for each worker
    this.setupWorkerEvents(this.entityWorker, 'entity');
    this.setupWorkerEvents(this.serviceWorker, 'service');
    this.setupWorkerEvents(this.nodeWorker, 'node');

    this.logger.log('Sync processors initialized and listening for events');
  }

  async onModuleDestroy() {
    await Promise.all([
      this.entityWorker?.close(),
      this.serviceWorker?.close(),
      this.nodeWorker?.close(),
      this.deadLetterWorker?.close(),
    ]);
    this.logger.log('Sync processors closed');
  }

  private setupWorkerEvents(worker: Worker<SyncEvent>, queueName: string) {
    worker.on('completed', (job) => {
      runInJobContext(job.data, () =>
        this.logger.debug(`[${queueName}] Job ${job.id} completed`),
      );
    });

    worker.on('failed', (job, error) => {
      runInJobContext(job?.data, () =>
        this.logger.error(
          `[${queueName}] Job ${job?.id} failed: ${getErrorMessage(error)}`,
        ),
      );
    });

    worker.on('error', (error) => {
      this.logger.error(
        `[${queueName}] Worker error: ${getErrorMessage(error)}`,
      );
    });
  }

  /**
   * Process one entity/service/node sync job. The job's start, outcome and duration
   * are logged as structured objects (one JSON line each with LOG_FORMAT=json).
   */
  private async processSyncJob(job: Job<SyncEvent>): Promise<void> {
    const event = job.data;
    const fields = {
      tenantId: event.tenantId,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      action: event.action,
      jobId: job.id,
      attempt: job.attemptsMade + 1,
      ...(event.metadata?.syncStage && { syncStage: event.metadata.syncStage }),
    };
    const startedAt = Date.now();
    this.logger.log({ event: 'sync_started', ...fields });
    try {
      await this.processSyncEvent(event);
    } catch (error) {
      this.logger.error({
        event: 'sync_failed',
        ...fields,
        durationMs: Date.now() - startedAt,
        error: getErrorMessage(error),
      });
      // A job that has used up its retries still counts as done for its bulk
      // operation, or Stage 2 would never start
      if (this.isFinalAttempt(job)) {
        await this.reportStage1Done(event).catch((reportError) =>
          this.logger.error(
            `Could not report bulk progress for ${event.resourceType} ${event.resourceId}: ${getErrorMessage(reportError)}`,
          ),
        );
      }
      throw error;
    }
    this.logger.log({
      event: 'sync_completed',
      ...fields,
      durationMs: Date.now() - startedAt,
    });
    await this.reportStage1Done(event);
  }

  private isFinalAttempt(job: Job<SyncEvent>): boolean {
    return job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
  }

  /**
   * Counts a Stage 1 job towards its bulk operation, exactly once per job: whatever
   * happened inside (no connection, no mapping set, a failed mapping set), the
   * job is done. Counting anywhere narrower would leave the operation waiting.
   */
  private async reportStage1Done(event: SyncEvent): Promise<void> {
    const metadata = event.metadata;
    if (metadata?.bulkOperationId && metadata.syncStage === 'stage1_creation') {
      await this.twoStageSyncOrchestrator.onStage1ResourceComplete(
        metadata.bulkOperationId,
      );
    }
  }

  /**
   * Handle failed jobs in dead letter queue
   */
  private async processDeadLetterJob(job: Job<SyncEvent>): Promise<void> {
    const event = job.data;
    this.logger.error(
      `Dead letter job: ${event.resourceType}.${event.action} for ${event.resourceId}`,
    );

    // Log to integration logs for visibility. The job is not tied to one
    // provider, and the logs API only accepts known providers or null.
    await this.integrationLogService.create(event.tenantId, {
      provider: null,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      level: 'error',
      message: `Sync failed after all retries: ${event.action}`,
      payload: { event, jobId: job.id, attemptsMade: job.attemptsMade },
    });
  }

  /**
   * Process a sync event - finds active connections and syncs to each provider
   */
  private async processSyncEvent(event: SyncEvent): Promise<void> {
    // Active connections of the tenant; a bulk job goes to its operation's provider only
    const connections = await this.prisma.externalConnection.findMany({
      where: {
        tenantId: event.tenantId,
        isActive: true,
        ...(event.metadata?.provider && { provider: event.metadata.provider }),
      },
    });

    if (connections.length === 0) {
      this.logger.debug(
        `No active connections for tenant ${event.tenantId}, skipping sync`,
      );
      return;
    }

    // Process sync for each active connection (credentials decrypted once, here)
    for (const connection of connections) {
      await this.syncToProvider(event, {
        ...connection,
        credentials: this.connectionCredentials.read(connection),
      });
    }
  }

  /**
   * Sync event data to a specific provider
   *
   * Each active mapping set for this resource type represents an independent sync
   * target (e.g., a Shopify metaobject AND a Shopify collection).  A failure in
   * one must never prevent the others from running.  Bulk progress is reported
   * once per job by processSyncJob, not here.
   */
  private async syncToProvider(
    event: SyncEvent,
    connection: { id: string; provider: Provider; credentials: unknown },
  ): Promise<void> {
    // Infrastructure query — if this fails, let BullMQ retry the job.
    const allMappingSets = await this.prisma.mappingSet.findMany({
      where: {
        tenantId: event.tenantId,
        provider: connection.provider,
        resourceType: event.resourceType,
        isActive: true,
      },
      include: {
        fieldMappings: {
          where: { enabled: true },
          orderBy: { position: 'asc' },
        },
      },
    });

    if (allMappingSets.length === 0) {
      this.logger.debug(
        `No mapping sets for ${connection.provider}/${event.resourceType}`,
      );
      return;
    }

    // Handle delete action
    if (event.action === 'deleted') {
      await this.handleDeleteSync(event, connection, allMappingSets);
      return;
    }

    // Process each mapping set INDEPENDENTLY.
    // A resource can map to multiple target types (e.g. metaobject AND collection).
    // Each mapping set has its own field mappings and must be processed on its own
    // merits — a failure in one must NOT block the remaining mapping sets.
    for (const mappingSet of allMappingSets) {
      try {
        await this.executeMappingSync(event, connection, mappingSet);
      } catch (error) {
        const errorMessage = getErrorMessage(error);
        // The other mapping sets still run
        this.logger.error({
          event: 'mapping_sync_failed',
          tenantId: event.tenantId,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          targetType: mappingSet.targetType,
          targetSubtype: mappingSet.targetSubtype,
          error: errorMessage,
        });
        // Do NOT re-throw.  The failure is already recorded in the SyncResource and
        // in integration logs inside executeMappingSync.  Other mapping sets proceed.
      }
    }
  }

  /**
   * Extract metafields from transformed data
   * The transformer creates nested structure: { metafields: { namespace: { key: value } } }
   * We need to convert this to Shopify format: [{ namespace, key, type, value }]
   *
   * @param transformedData - The transformed data containing metafields
   * @param fieldMappings - Field mappings to determine correct type for reference fields
   */
  private extractMetafieldsFromTransformedData(
    transformedData: Record<string, unknown>,
    fieldMappings?: Array<{
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
    }>,
  ): Array<{ namespace: string; key: string; type: string; value: string }> {
    const metafields: Array<{
      namespace: string;
      key: string;
      type: string;
      value: string;
    }> = [];

    // Check if there's a nested 'metafields' object in the transformed data
    const metafieldsObj = transformedData['metafields'];
    if (!metafieldsObj || typeof metafieldsObj !== 'object') {
      return metafields;
    }

    // Iterate through namespaces
    for (const [namespace, namespaceObj] of Object.entries(
      metafieldsObj as Record<string, unknown>,
    )) {
      if (!namespaceObj || typeof namespaceObj !== 'object') {
        continue;
      }

      // Iterate through keys within the namespace
      for (const [key, fieldValue] of Object.entries(
        namespaceObj as Record<string, unknown>,
      )) {
        // Skip if value is null/undefined/empty
        if (
          fieldValue === null ||
          fieldValue === undefined ||
          fieldValue === ''
        ) {
          continue;
        }

        // Build the full external field path for lookup
        const externalFieldPath = `metafields.${namespace}.${key}`;

        // Find the corresponding field mapping to determine the correct type
        const fieldMapping = fieldMappings?.find(
          (fm) => fm.externalField === externalFieldPath,
        );

        // Determine type based on transformer or value type
        let type: string;
        let value: string;

        // Check if this is a reference field (shopify_reference_gid transformer)
        if (fieldMapping?.transformer === 'shopify_reference_gid') {
          const config = fieldMapping.config as
            { targetType?: string } | undefined;
          const targetType = config?.targetType;
          const isArray = Array.isArray(fieldValue);

          // Determine the base reference type
          let baseType: string;
          switch (targetType) {
            case 'metaobject':
              baseType = 'metaobject_reference';
              break;
            case 'collection':
              baseType = 'collection_reference';
              break;
            case 'product':
              baseType = 'product_reference';
              break;
            default: {
              // Fallback: try to detect from GID format
              const gidStr = isArray
                ? toText(fieldValue[0])
                : toText(fieldValue);
              if (gidStr.includes('Metaobject')) {
                baseType = 'metaobject_reference';
              } else if (gidStr.includes('Collection')) {
                baseType = 'collection_reference';
              } else if (gidStr.includes('Product')) {
                baseType = 'product_reference';
              } else {
                baseType = 'single_line_text_field';
              }
            }
          }

          // Use list type if value is an array
          if (isArray) {
            type = `list.${baseType}`;
            // For list types, value must be a JSON array of GIDs
            value = JSON.stringify(fieldValue);
          } else {
            type = baseType;
            value = toText(fieldValue);
          }
        } else if (Array.isArray(fieldValue)) {
          // Handle non-reference arrays
          type = 'list.single_line_text_field';
          value = JSON.stringify(fieldValue);
        } else if (typeof fieldValue === 'boolean') {
          type = 'boolean';
          value = fieldValue.toString();
        } else if (typeof fieldValue === 'number') {
          type = Number.isInteger(fieldValue)
            ? 'number_integer'
            : 'number_decimal';
          value = fieldValue.toString();
        } else if (typeof fieldValue === 'object') {
          type = 'json';
          value = JSON.stringify(fieldValue);
        } else {
          // Default to single_line_text_field for strings
          type = 'single_line_text_field';
          value = toText(fieldValue);
        }

        metafields.push({ namespace, key, type, value });
        this.logger.debug(
          `Extracted metafield: ${namespace}.${key} = ${value} (type: ${type})`,
        );
      }
    }

    return metafields;
  }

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
        (entity.services as SortableService[]).sort((a, b) => {
          // Primary sort: serviceTemplate.position
          const templatePosA = a?.serviceTemplate?.position ?? 0;
          const templatePosB = b?.serviceTemplate?.position ?? 0;
          if (templatePosB !== templatePosA) {
            return templatePosB - templatePosA; // Descending order
          }

          // Secondary sort: variant option position
          const variantPosA = this.getVariantOptionPosition(
            a?.variantKey,
            a?.serviceTemplate?.variantSchema,
          );
          const variantPosB = this.getVariantOptionPosition(
            b?.variantKey,
            b?.serviceTemplate?.variantSchema,
          );
          return variantPosB - variantPosA; // Descending order
        });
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
  private async executeMappingSync(
    event: SyncEvent,
    connection: { id: string; provider: Provider; credentials: unknown },
    mappingSet: {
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
    },
  ): Promise<void> {
    if (!event.data) {
      this.logger.warn(
        `No data in event for ${event.resourceType}/${event.resourceId}`,
      );
      return;
    }

    // Prepare data - for node syncs, conditionally include services based on nodeTypeFilter
    const preparedData = this.prepareNodeDataForSync(
      event,
      mappingSet.nodeTypeFilter,
    );

    // Check if this is part of a two-stage sync operation
    const metadata = event.metadata;
    const syncStage = metadata?.syncStage || null;

    // Prepare field mappings - filter based on stage if applicable
    let fieldMappingsToUse: Array<{
      id: string;
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }> = mappingSet.fieldMappings.map((fm) => ({
      id: fm.internalField, // Add id for filtering
      internalField: fm.internalField,
      externalField: fm.externalField,
      transformer: fm.transformer,
      config: (fm.config as Record<string, unknown> | null) ?? undefined,
      enabled: fm.enabled,
    }));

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

    // Transform the data using the provider's transformer
    const fieldMappings = fieldMappingsToUse;

    // Use async transformation for Shopify (supports image upload and other async operations)
    let transformedData: { data: Record<string, unknown>; errors: string[] };
    if (connection.provider === 'shopify') {
      transformedData = await this.providerRegistry.transformRecordAsync(
        connection.provider,
        preparedData,
        fieldMappings,
        event.tenantId,
        connection.credentials as ShopifyCredentials,
      );
    } else {
      // Use synchronous transformation for other providers
      transformedData = this.providerRegistry.transformRecord(
        connection.provider,
        preparedData,
        fieldMappings,
      );
    }

    // Get the resource type key for sync_target_config lookup
    const resourceTypeKey = this.getResourceTypeKey(event);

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

    // Update or create sync resource
    const syncResource = await this.upsertSyncResource(
      event,
      connection,
      mappingSet,
    );

    // Call the provider API to sync the data
    let syncResult: {
      externalId: string | null;
      externalHandle: string | null;
    } = {
      externalId: null,
      externalHandle: null,
    };
    try {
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
      // Mark the SyncResource as failed so its status accurately reflects reality.
      // Without this the record stays stuck in 'syncing' indefinitely.
      await this.prisma.syncResource
        .update({
          where: { id: syncResource.id },
          data: { syncStatus: 'failed' },
        })
        .catch((updateErr) => {
          this.logger.error(
            `Failed to mark sync resource ${syncResource.id} as failed: ${getErrorMessage(updateErr)}`,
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
      throw apiError;
    }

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
      return;
    }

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

    // Bulk progress is reported once per job (processSyncJob), not per mapping set:
    // a resource can have several target types (e.g. metaobject + collection).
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
      return this.syncToShopify(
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
   * Sync data to Shopify
   * @param credentials - Shopify API credentials
   * @param targetType - The target type (e.g., 'metaobject', 'product', 'collection')
   * @param targetSubtype - The target subtype (e.g., metaobject type handle)
   * @param transformedData - The transformed data to sync
   * @param existingExternalId - The existing external ID if updating
   * @param sourceData - The original source data
   * @param templateSuffix - Optional template suffix for online store rendering
   * @param provider - The provider name
   * @param ruleContext - Context for resolving collection rules
   * @param fieldMappings - Field mappings for metafield type resolution
   */
  private async syncToShopify(
    credentials: ShopifyCredentials,
    targetType: string,
    targetSubtype: string | null,
    transformedData: Record<string, unknown>,
    existingExternalId: string | null,
    sourceData: Record<string, unknown>,
    templateSuffix?: string | null,
    provider?: Provider,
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
    if (targetType === 'metaobject' && targetSubtype) {
      // Get handle from transformed data or generate from source slug
      const handle =
        (transformedData['handle'] as string) ||
        (sourceData['slug'] as string) ||
        '';

      // Get fields - they should be in the transformed data under 'fields' or at the root level
      let fields: Record<string, unknown>;
      if (
        transformedData['fields'] &&
        typeof transformedData['fields'] === 'object'
      ) {
        fields = transformedData['fields'] as Record<string, unknown>;
      } else {
        // If fields are at root level, extract them (excluding reserved/collection-specific keys)
        fields = { ...transformedData };
        delete fields['handle'];
        // Remove 'metafields' - this is for collections, not metaobjects
        // Metaobjects use direct field names, not metafields
        delete fields['metafields'];
      }

      this.logger.log(
        `Syncing to Shopify metaobject ${targetSubtype} with handle: ${handle}`,
      );
      this.logger.debug(`Fields: ${JSON.stringify(fields)}`);

      // Build capabilities if templateSuffix is provided
      const capabilities = templateSuffix
        ? {
            onlineStore: {
              templateSuffix,
            },
          }
        : undefined;

      if (templateSuffix) {
        this.logger.log(`Using templateSuffix: ${templateSuffix}`);
      }

      // Update the metaobject synced before (renaming its handle), else upsert by handle
      const result = await this.shopifyApiService.saveMetaobject(
        credentials,
        targetSubtype,
        handle,
        fields,
        capabilities,
        existingExternalId,
      );

      return { externalId: result.id, externalHandle: result.handle };
    }

    // Handle collection target type
    if (targetType === 'collection') {
      // Collection sync requires a rule template or override - skip if none exists
      if (!ruleContext || !provider) {
        this.logger.warn('Collection sync skipped: missing rule context');
        return { externalId: null, externalHandle: null };
      }

      // Resolve collection rules - this checks for override first, then template
      const ruleSet = await this.collectionRuleResolver.getResolvedRules(
        ruleContext.tenantId,
        provider,
        ruleContext.syncResourceId,
        ruleContext.resourceType,
        ruleContext.resourceTypeKey,
        sourceData,
      );

      // Skip sync if no rule template/override exists for this resource type + key
      if (!ruleSet || ruleSet.rules.length === 0) {
        this.logger.log(
          `Collection sync skipped for ${ruleContext.resourceType}/${ruleContext.resourceTypeKey}: no collection rule template defined`,
        );
        return { externalId: null, externalHandle: null };
      }

      // Get handle from transformed data or generate from source slug
      const handle =
        (transformedData['handle'] as string) ||
        (sourceData['slug'] as string) ||
        '';
      const title =
        (transformedData['title'] as string) ||
        (sourceData['name'] as string) ||
        '';

      // Extract metafields from transformed data (pass field mappings for type resolution)
      const metafields = this.extractMetafieldsFromTransformedData(
        transformedData,
        fieldMappings,
      );
      if (metafields.length > 0) {
        this.logger.log(
          `Extracted ${metafields.length} metafield(s) for collection sync`,
        );
      }

      // Build collection input from transformed data
      const collectionInput: {
        title: string;
        descriptionHtml?: string;
        templateSuffix?: string;
        seo?: { title?: string; description?: string };
        image?: { src?: string; altText?: string };
        ruleSet: {
          appliedDisjunctively: boolean;
          rules: Array<{
            column: string;
            relation: string;
            condition: string;
          }>;
        };
        metafields?: Array<{
          namespace: string;
          key: string;
          type: string;
          value: string;
        }>;
      } = {
        title,
        ruleSet, // Always include ruleSet for smart collections
      };

      // Add metafields if present
      if (metafields.length > 0) {
        collectionInput.metafields = metafields;
      }

      // Add description if present
      if (transformedData['descriptionHtml']) {
        collectionInput.descriptionHtml = transformedData[
          'descriptionHtml'
        ] as string;
      } else if (transformedData['description']) {
        collectionInput.descriptionHtml = transformedData[
          'description'
        ] as string;
      }

      // Add template suffix if provided
      if (templateSuffix) {
        collectionInput.templateSuffix = templateSuffix;
        this.logger.log(`Using templateSuffix: ${templateSuffix}`);
      }

      // Add SEO if present
      if (transformedData['seoTitle'] || transformedData['seoDescription']) {
        collectionInput.seo = {
          title: transformedData['seoTitle'] as string | undefined,
          description: transformedData['seoDescription'] as string | undefined,
        };
      }

      // Add image if present
      if (transformedData['image']) {
        collectionInput.image = {
          src: transformedData['image'] as string,
          altText: (transformedData['imageAlt'] as string) || title,
        };
      }

      this.logger.log(
        `Syncing to Shopify smart collection with handle: ${handle}`,
      );
      this.logger.log(
        `Adding ${ruleSet.rules.length} collection rule(s) with disjunctive=${ruleSet.appliedDisjunctively}`,
      );
      if (collectionInput.metafields && collectionInput.metafields.length > 0) {
        this.logger.log(
          `Including ${collectionInput.metafields.length} metafield(s): ${collectionInput.metafields.map((m) => `${m.namespace}.${m.key}`).join(', ')}`,
        );
      }
      this.logger.debug(`Collection input: ${JSON.stringify(collectionInput)}`);

      // Update the collection synced before (renaming its handle), else upsert by handle
      const result = await this.shopifyApiService.saveCollection(
        credentials,
        handle,
        collectionInput,
        existingExternalId,
      );

      // Auto-publish to configured sales channels if enabled
      if (
        credentials.auto_publish_collections !== false &&
        credentials.sales_channel_ids?.length &&
        result.id
      ) {
        try {
          const publishResult = await this.shopifyApiService.publishCollection(
            credentials,
            result.id,
            credentials.sales_channel_ids,
          );
          if (publishResult.published.length > 0) {
            this.logger.log(
              `Auto-published collection ${result.handle} to ${publishResult.published.length} sales channel(s)`,
            );
          }
          if (publishResult.errors.length > 0) {
            this.logger.warn(
              `Auto-publish had ${publishResult.errors.length} error(s): ${publishResult.errors.join(', ')}`,
            );
          }
        } catch (publishError) {
          // Log but don't fail the sync - collection was created successfully
          this.logger.warn(
            `Auto-publish failed for collection ${result.handle}: ${getErrorMessage(publishError)}`,
          );
        }
      }

      return { externalId: result.id, externalHandle: result.handle };
    }

    // Handle other Shopify target types (product, page, etc.)
    this.logger.warn(`Shopify target type ${targetType} not yet implemented`);
    return { externalId: null, externalHandle: null };
  }

  /**
   * Handle delete sync - marks resource as deleted in external system
   */
  private async handleDeleteSync(
    event: SyncEvent,
    connection: { id: string; provider: Provider; credentials: unknown },
    mappingSets: Array<{
      id: string;
      targetType: string;
      targetSubtype: string | null;
    }>,
  ): Promise<void> {
    for (const mappingSet of mappingSets) {
      // Find existing sync resource
      const syncResource = await this.prisma.syncResource.findFirst({
        where: {
          tenantId: event.tenantId,
          provider: connection.provider,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          targetType: mappingSet.targetType,
        },
      });

      if (!syncResource) {
        // No sync resource found, nothing to delete
        continue;
      }

      const externalId = syncResource.externalId;

      if (externalId) {
        try {
          // Call provider API to delete the resource
          await this.deleteFromProviderApi(
            connection.provider,
            connection.credentials,
            mappingSet.targetType,
            externalId,
          );

          // Log success
          await this.integrationLogService.create(event.tenantId, {
            provider: connection.provider,
            resourceType: event.resourceType,
            resourceId: event.resourceId,
            level: 'info',
            message: `Deleted from ${mappingSet.targetType}`,
            payload: { externalId },
          });
        } catch (error) {
          // Keep the record: without it nothing could delete the provider's copy
          // later. Manual Unsync retries it, or clears it if the copy is already gone.
          const errorMessage = getErrorMessage(error);
          await this.prisma.syncResource.update({
            where: { id: syncResource.id },
            data: { syncStatus: 'delete_failed', errorMessage },
          });
          await this.integrationLogService.create(event.tenantId, {
            provider: connection.provider,
            resourceType: event.resourceType,
            resourceId: event.resourceId,
            level: 'warning',
            message: `Delete from ${mappingSet.targetType} failed: ${errorMessage}. Retry it from Manual Unsync.`,
            payload: { externalId },
          });
          continue;
        }
      }

      // The provider's copy is gone (or never existed): drop the record so a
      // recreated resource can sync again
      await this.prisma.syncResource.delete({
        where: { id: syncResource.id },
      });

      // Log the sync record deletion
      await this.integrationLogService.create(event.tenantId, {
        provider: connection.provider,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        level: 'info',
        message: `Sync record deleted for ${mappingSet.targetType}`,
        payload: { syncResourceId: syncResource.id, externalId },
      });
    }
  }

  /**
   * Delete a resource from the provider's API
   */
  private async deleteFromProviderApi(
    provider: Provider,
    credentials: unknown,
    targetType: string,
    externalId: string,
  ): Promise<void> {
    if (provider === 'shopify') {
      switch (targetType) {
        case 'metaobject':
          await this.shopifyApiService.deleteMetaobject(
            credentials as ShopifyCredentials,
            externalId,
          );
          return;
        case 'collection':
          await this.shopifyApiService.deleteCollection(
            credentials as ShopifyCredentials,
            externalId,
          );
          return;
        case 'product':
          await this.shopifyApiService.deleteProduct(
            credentials as ShopifyCredentials,
            externalId,
          );
          return;
        default:
          this.logger.warn(
            `Shopify delete for ${targetType} not yet implemented`,
          );
          return;
      }
    }

    this.logger.log(
      `Delete from ${provider}/${targetType} not yet implemented`,
    );
  }

  /**
   * Create or update sync resource record
   * Uses atomic upsert to prevent race conditions with unique constraint
   */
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

  /**
   * Extract variant option position from variantSchema.options using variantKey.
   * Supports both array format: [{ key: "k1", position: 1 }]
   * and object format: { k1: { position: 1 } }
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
