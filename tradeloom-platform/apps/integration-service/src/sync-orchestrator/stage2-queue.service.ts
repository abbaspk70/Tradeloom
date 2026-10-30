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
} from '@app/shared';
import { RelationshipBuilderService } from '../sync-engine/relationship-builder.service';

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
