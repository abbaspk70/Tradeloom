import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Job, Queue, Worker } from 'bullmq';
import {
  DEFAULT_JOB_OPTIONS,
  REDIS_CONFIG,
  STAGE2_QUEUE,
  getErrorMessage,
  getErrorStack,
  runInJobContext,
  withCorrelationId,
  PrismaService,
  alertOnFinalFailure,
} from '@app/shared';
import { RelationshipBuilderService } from '../relationship-builder.service';
import { RelationshipRetryService } from '../relationship-retry.service';

export interface Stage2Job {
  tenantId: string;
  operationId: string;
}

/**
 * Runs Stage 2 of a bulk sync as a BullMQ job instead of in the process that
 * finished Stage 1: a restart or deploy mid-way leaves a stalled job that BullMQ
 * runs again, and buildBulkRelationships skips resources that already finished.
 */
@Injectable()
export class Stage2QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(Stage2QueueService.name);
  private queue: Queue<Stage2Job>;
  private worker: Worker<Stage2Job>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly relationshipBuilder: RelationshipBuilderService,
    private readonly relationshipRetry: RelationshipRetryService,
  ) {}

  onModuleInit() {
    const connection = {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    };
    this.queue = new Queue<Stage2Job>(STAGE2_QUEUE, { connection });
    this.worker = new Worker<Stage2Job>(
      STAGE2_QUEUE,
      async (job) => runInJobContext(job.data, () => this.process(job)),
      // One operation at a time; a restart counts as a stall, allow a few
      { connection, concurrency: 1, maxStalledCount: 3 },
    );
    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure('integration-service', STAGE2_QUEUE, job, error),
    );
    // markFailed logs its own errors, so nothing is left to reject
    this.worker.on('failed', (job, error) => {
      void runInJobContext(job?.data, () => this.onJobFailed(job, error));
    });
    this.worker.on('error', (error) =>
      this.logger.error(`Stage 2 worker error: ${getErrorMessage(error)}`),
    );
  }

  async onModuleDestroy() {
    await Promise.all([this.worker?.close(), this.queue?.close()]);
  }

  /** Queues Stage 2 for an operation; a failure to queue is recorded on it. */
  async enqueue(tenantId: string, operationId: string): Promise<void> {
    try {
      await this.queue.add(
        'stage2',
        withCorrelationId({ tenantId, operationId }),
        // One job per operation, even if Stage 2 is requested twice
        { ...DEFAULT_JOB_OPTIONS, jobId: `stage2-${operationId}` },
      );
    } catch (error) {
      await this.markFailed(operationId, error);
    }
  }

  private async process(job: Job<Stage2Job>): Promise<void> {
    const { operationId } = job.data;
    try {
      await this.relationshipBuilder.buildBulkRelationships(operationId);
    } catch (error) {
      // Earlier attempts are retried with backoff; the last one is recorded
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        await this.markFailed(operationId, error);
      }
      throw error;
    }
    await this.retryPendingRelationships(operationId);
  }

  // BullMQ fails a job that stalled more than maxStalledCount times
  // (deferredFailure) without running process(), which records failures itself
  private async onJobFailed(
    job: Job<Stage2Job> | undefined,
    error: Error,
  ): Promise<void> {
    if (job?.deferredFailure)
      await this.markFailed(job.data.operationId, error);
  }

  // After a Stage 2, retry pending relationships for ALL resource types: this
  // resolves cross-resource references that were not available during it
  private async retryPendingRelationships(operationId: string): Promise<void> {
    const operation = await this.prisma.bulkSyncOperation.findUnique({
      where: { id: operationId },
    });
    if (!operation) return;

    this.logger.log(
      `Stage 2 complete for ${operation.resourceType}. Retrying any pending relationships across all resource types...`,
    );

    try {
      const retryResult =
        await this.relationshipRetry.retryAllPendingRelationships(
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
        `Failed to retry pending relationships: ${getErrorMessage(error)}`,
      );
      // Don't fail the operation - the main sync is complete
    }
  }

  // The update must be awaited: Prisma queries do not run until they are
  private async markFailed(operationId: string, error: unknown): Promise<void> {
    this.logger.error(
      `Stage 2 failed for operation ${operationId}: ${getErrorMessage(error)}`,
      getErrorStack(error),
    );
    try {
      await this.prisma.bulkSyncOperation.update({
        where: { id: operationId },
        data: { stage2Status: 'failed', completedAt: new Date() },
      });
    } catch (updateError) {
      this.logger.error(
        `Could not mark operation ${operationId} as failed: ${getErrorMessage(updateError)}`,
        getErrorStack(updateError),
      );
    }
  }
}
