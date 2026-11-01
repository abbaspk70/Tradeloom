import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { Worker, Job } from 'bullmq';
import { Prisma } from '@prisma/client';
import {
  SYNC_QUEUES,
  DEAD_LETTER_QUEUE,
  REDIS_CONFIG,
  SyncEvent,
  EntitySyncEvent,
  ServiceSyncEvent,
  NodeSyncEvent,
  runInJobContext,
  compareServicesForSync,
  EventBusService,
  DEPENDENT_SYNC_DELAY_MS,
} from '@app/shared';
import type { OrderedService } from '@app/shared';
import { getErrorMessage, PrismaService } from '@app/shared';
import { MappingService } from '../mappings/mapping.service';
import { ProviderRegistry } from '../providers/provider.registry';
import { IntegrationLogService } from '../logs/integration-log.service';
import type { ShopifyCredentials } from '../providers/shopify/shopify-api.service';
import { ShopifySyncTarget } from '../providers/shopify/shopify-sync-target';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { TwoStageSyncOrchestratorService } from '../sync-orchestrator/two-stage-sync-orchestrator.service';
import { CollectionRuleResolverService } from '../collection-rules/collection-rule-resolver.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import { SourceDataService } from '../source-data/source-data.service';
import { DependentSyncService } from '../dependent-sync/dependent-sync.service';
import { ShopifyTransientError } from '../providers/shopify/shopify-errors';
import { isPendingReference } from '../providers/shopify/shopify.adapter';
import type { Provider } from '@app/shared';

/**
 * SyncProcessorService
 *
 * BullMQ worker that consumes sync events from queues.
 * Processes entity, service, and node sync events in real-time.
 */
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
    private readonly shopifySyncTarget: ShopifySyncTarget,
    private readonly fieldMappingFilter: FieldMappingFilterService,
    private readonly twoStageSyncOrchestrator: TwoStageSyncOrchestratorService,
    private readonly collectionRuleResolver: CollectionRuleResolverService,
    private readonly sourceData: SourceDataService,
    private readonly dependentSync: DependentSyncService,
    private readonly eventBus: EventBusService,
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
      runInJobContext(job?.data, () => {
        this.logger.error(
          `[${queueName}] Job ${job?.id} failed: ${getErrorMessage(error)}`,
        );
        if (job) void this.onJobFailed(job);
      });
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
      ...(event.metadata?.dependentOf && {
        dependentOf: event.metadata.dependentOf,
      }),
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
      if (this.isFinalAttempt(job) && event.metadata?.retryFailed) {
        await this.reportRetryExhausted(event, job, error);
      }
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

  /**
   * The last retry after a transient provider error failed too: the targets stay
   * failed (with the reason) until the next change or a manual sync. Best effort:
   * this only reports.
   */
  private async reportRetryExhausted(
    event: SyncEvent,
    job: Job<SyncEvent>,
    error: unknown,
  ): Promise<void> {
    const attempts = job.attemptsMade + 1;
    this.logger.error({
      event: 'sync_retry_exhausted',
      tenantId: event.tenantId,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      provider: event.metadata?.provider,
      attempts,
      error: getErrorMessage(error),
    });
    await this.integrationLogService
      .create(event.tenantId, {
        provider: event.metadata?.provider ?? null,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        level: 'error',
        message: `Gave up retrying after ${attempts} attempts: ${getErrorMessage(error)}. Sync it again manually once ${event.metadata?.provider ?? 'the provider'} is reachable.`,
        payload: { jobId: job.id },
      })
      .catch((logError) =>
        this.logger.error(
          `Could not log the exhausted retry of ${event.resourceType} ${event.resourceId}: ${getErrorMessage(logError)}`,
        ),
      );
  }

  /**
   * BullMQ fails a job that stalled too often (deferredFailure) without running
   * processSyncJob, so it was never counted towards its bulk operation.
   */
  private async onJobFailed(job: Job<SyncEvent>): Promise<void> {
    if (!job.deferredFailure) return;
    await this.reportStage1Done(job.data).catch((reportError) =>
      this.logger.error(
        `Could not report bulk progress for stalled job ${job.id}: ${getErrorMessage(reportError)}`,
      ),
    );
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
   * Process a sync event - finds active connections and syncs to each provider,
   * then schedules the re-sync of resources that copy this one (not for bulk or
   * dependent jobs)
   */
  private async processSyncEvent(queuedEvent: SyncEvent): Promise<void> {
    const { dependentOf, retryFailed, bulkOperationId } =
      queuedEvent.metadata ?? {};
    const event =
      dependentOf || retryFailed
        ? await this.withCurrentData(queuedEvent)
        : queuedEvent;
    if (!event) return;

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

    // Bulk sync covers every resource and dependent jobs must not fan out again
    const scheduleDependents = !bulkOperationId && !dependentOf;
    const objectsBefore = scheduleDependents
      ? await this.providerObjects(event)
      : 0;

    // Process sync for each active connection (credentials decrypted once, here)
    const transientFailures = new Map<Provider, ShopifyTransientError>();
    for (const connection of connections) {
      const failure = await this.syncToProvider(event, {
        ...connection,
        credentials: this.connectionCredentials.read(connection),
      });
      if (failure) transientFailures.set(connection.provider, failure);
    }

    if (transientFailures.size > 0) {
      // A retry job fails so BullMQ's backoff tries it again; anything else
      // queues one, and its own job still succeeds (bulk counts it once)
      if (retryFailed) throw transientFailures.values().next().value;
      await this.scheduleRetries(event, [...transientFailures.keys()]);
    }

    if (!scheduleDependents || event.action === 'deleted') {
      if (scheduleDependents)
        await this.dependentSync.scheduleDependents(event);
      return;
    }
    const objectsAfter = await this.providerObjects(event);
    // A resource's targets reference each other (a category page links its own
    // collection, the collection its page). One written before the other existed
    // left that link out, so a new object next to another one means syncing again
    if (objectsAfter > objectsBefore && objectsAfter > 1) {
      await this.eventBus.publishDependentSync(
        {
          ...event,
          action: 'updated',
          data: null,
          previous: undefined,
          metadata: {
            dependentOf: `${event.resourceType}:${event.resourceId}`,
          },
        },
        DEPENDENT_SYNC_DELAY_MS,
      );
    }
    // Lists that reference this resource left it out while it had no provider
    // object (a create Shopify rejected), so its first one counts as a create
    const appeared = objectsBefore === 0 && objectsAfter > 0;
    // A retry repeats a change whose dependents were already scheduled
    if (retryFailed && !appeared) return;
    await this.dependentSync.scheduleDependents(
      appeared ? { ...event, action: 'created' } : event,
    );
  }

  private async scheduleRetries(
    event: SyncEvent,
    providers: Provider[],
  ): Promise<void> {
    for (const provider of providers) {
      const base = {
        tenantId: event.tenantId,
        resourceId: event.resourceId,
        action: 'updated' as const,
        timestamp: new Date(),
        data: null,
        metadata: { retryFailed: true, provider },
      };
      await this.eventBus.publishRetrySync(
        event.resourceType === 'entity'
          ? { ...base, resourceType: 'entity' }
          : event.resourceType === 'node'
            ? { ...base, resourceType: 'node' }
            : { ...base, resourceType: 'service' },
      );
      this.logger.log({
        event: 'sync_retry_scheduled',
        tenantId: event.tenantId,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        provider,
      });
    }
  }

  // How many of the resource's targets have an object in a provider
  private providerObjects(event: SyncEvent): Promise<number> {
    return this.prisma.syncResource.count({
      where: {
        tenantId: event.tenantId,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        externalId: { not: null },
      },
    });
  }

  /**
   * A dependent re-sync is queued without data, so the job syncs what the resource
   * looks like when it runs. Null when the resource was deleted in the meantime.
   */
  private async withCurrentData(event: SyncEvent): Promise<SyncEvent | null> {
    try {
      const data = await this.sourceData.load(
        event.tenantId,
        event.resourceType,
        event.resourceId,
      );
      return { ...event, data } as SyncEvent;
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      this.logger.debug(
        `Dependent ${event.resourceType} ${event.resourceId} no longer exists, skipping`,
      );
      return null;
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
  /**
   * Returns the first transient provider error (worth retrying later), if any.
   */
  private async syncToProvider(
    event: SyncEvent,
    connection: { id: string; provider: Provider; credentials: unknown },
  ): Promise<ShopifyTransientError | undefined> {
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

    // Handle delete action (a failed delete is kept as delete_failed for Manual Unsync)
    if (event.action === 'deleted') {
      await this.handleDeleteSync(event, connection, allMappingSets);
      return;
    }

    // A retry syncs only the targets that are still failed
    const mappingSets = event.metadata?.retryFailed
      ? await this.failedMappingSets(event, connection.provider, allMappingSets)
      : allMappingSets;
    let transientFailure: ShopifyTransientError | undefined;

    // Process each mapping set INDEPENDENTLY.
    // A resource can map to multiple target types (e.g. metaobject AND collection).
    // Each mapping set has its own field mappings and must be processed on its own
    // merits — a failure in one must NOT block the remaining mapping sets.
    for (const mappingSet of mappingSets) {
      try {
        await this.executeMappingSync(event, connection, mappingSet);
      } catch (error) {
        if (error instanceof ShopifyTransientError) transientFailure ??= error;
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
    return transientFailure;
  }

  private async failedMappingSets<M extends { targetType: string }>(
    event: SyncEvent,
    provider: Provider,
    mappingSets: M[],
  ): Promise<M[]> {
    const failed = await this.prisma.syncResource.findMany({
      where: {
        tenantId: event.tenantId,
        provider,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        syncStatus: 'failed',
      },
      select: { targetType: true },
    });
    const failedTargets = new Set(failed.map((row) => row.targetType));
    return mappingSets.filter((set) => failedTargets.has(set.targetType));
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

    // Update or create sync resource (before the transform: an image upload in it
    // can fail, and a failed record is what a retry looks for)
    const syncResource = await this.upsertSyncResource(
      event,
      connection,
      mappingSet,
    );

    let transformedData:
      { data: Record<string, unknown>; errors: string[] } | undefined;
    let syncResult: {
      externalId: string | null;
      externalHandle: string | null;
    };
    try {
      // Use async transformation for Shopify (supports image upload and other async operations)
      transformedData =
        connection.provider === 'shopify'
          ? await this.providerRegistry.transformRecordAsync(
              connection.provider,
              preparedData,
              fieldMappings,
              event.tenantId,
              connection.credentials as ShopifyCredentials,
            )
          : // Use synchronous transformation for other providers
            this.providerRegistry.transformRecord(
              connection.provider,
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
      // Mark the SyncResource as failed, with the reason, so its status reflects
      // reality (and a retry finds it). Without this it stays 'syncing'.
      await this.prisma.syncResource
        .update({
          where: { id: syncResource.id },
          data: {
            syncStatus: 'failed',
            errorMessage: getErrorMessage(apiError),
          },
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
      await this.shopifySyncTarget.deleteFromShopify(
        credentials as ShopifyCredentials,
        targetType,
        externalId,
      );
      return;
    }

    this.logger.log(
      `Delete from ${provider}/${targetType} not yet implemented`,
    );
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
