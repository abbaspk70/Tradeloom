import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { Worker, Job } from 'bullmq';
import {
  SYNC_QUEUES,
  DEAD_LETTER_QUEUE,
  REDIS_CONFIG,
  SyncEvent,
  runInJobContext,
  alertOnFinalFailure,
} from '@app/shared';
import { getErrorMessage, PrismaService } from '@app/shared';
import { IntegrationLogService } from '../logs/integration-log.service';
import { TwoStageSyncOrchestratorService } from './orchestrator/two-stage-sync-orchestrator.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import { ShopifyTransientError } from '../providers/shopify/shopify-errors';
import type { Provider } from '@app/shared';
import { MappingSyncService } from './mapping-sync.service';
import { SyncDeleteService } from './sync-delete.service';
import { SyncFollowUpService } from './sync-follow-up.service';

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
  private locationWorker: Worker<SyncEvent>;
  private tradeInWorker: Worker<SyncEvent>;
  private deadLetterWorker: Worker<SyncEvent>;

  constructor(
    private readonly connectionCredentials: ConnectionCredentialsService,
    private readonly prisma: PrismaService,
    private readonly integrationLogService: IntegrationLogService,
    private readonly twoStageSyncOrchestrator: TwoStageSyncOrchestratorService,
    private readonly mappingSync: MappingSyncService,
    private readonly deletes: SyncDeleteService,
    private readonly followUps: SyncFollowUpService,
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

    this.locationWorker = new Worker<SyncEvent>(
      SYNC_QUEUES.LOCATION,
      async (job) => runInJobContext(job.data, () => this.processSyncJob(job)),
      { connection, concurrency },
    );

    this.tradeInWorker = new Worker<SyncEvent>(
      SYNC_QUEUES.TRADE_IN,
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
    this.setupWorkerEvents(this.locationWorker, 'location');
    this.setupWorkerEvents(this.tradeInWorker, 'trade_in');

    this.logger.log('Sync processors initialized and listening for events');
  }

  async onModuleDestroy() {
    await Promise.all([
      this.entityWorker?.close(),
      this.serviceWorker?.close(),
      this.nodeWorker?.close(),
      this.locationWorker?.close(),
      this.tradeInWorker?.close(),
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

    // The operator hears of a job that failed its last attempt (observability.md O6)
    worker.on('failed', (job, error) =>
      alertOnFinalFailure('integration-service', queueName, job, error),
    );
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
    const { dependentOf, retryFailed, bulkOperationId, campaignAt } =
      queuedEvent.metadata ?? {};
    // Creates and updates are queued without data (SourceDataService is the one
    // builder): the job syncs the resource as it is when it runs, and skips one
    // deleted meanwhile. A delete has no row left to load.
    const event = campaignAt
      ? await this.followUps.withCampaignSwitch(queuedEvent, campaignAt)
      : queuedEvent.data === null && queuedEvent.action !== 'deleted'
        ? await this.followUps.withCurrentData(queuedEvent)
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
      ? await this.followUps.providerObjects(event)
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
      await this.followUps.scheduleRetries(event, [
        ...transientFailures.keys(),
      ]);
    }

    if (!scheduleDependents) return;
    await this.followUps.afterSync(event, objectsBefore, retryFailed);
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
      await this.deletes.handleDeleteSync(event, connection, allMappingSets);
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
        await this.mappingSync.executeMappingSync(
          event,
          connection,
          mappingSet,
        );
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
}
