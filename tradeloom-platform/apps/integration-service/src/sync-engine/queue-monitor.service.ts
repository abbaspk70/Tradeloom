import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { Queue, Job, JobType } from 'bullmq';
import {
  SYNC_QUEUES,
  STAGE2_QUEUE,
  LOOKUP_QUEUE,
  DEAD_LETTER_QUEUE,
  REDIS_CONFIG,
  DEFAULT_JOB_OPTIONS,
  apiError,
} from '@app/shared';
import type { JobInfo, QueueStats } from '@app/shared';

/**
 * QueueMonitorService
 *
 * Provides monitoring and management capabilities for sync queues.
 */
@Injectable()
export class QueueMonitorService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueMonitorService.name);

  private entityQueue: Queue;
  private serviceQueue: Queue;
  private nodeQueue: Queue;
  private locationQueue: Queue;
  private tradeInQueue: Queue;
  private stage2Queue: Queue;
  private lookupQueue: Queue;
  private deadLetterQueue: Queue;

  private queues: Map<string, Queue>;

  constructor() {
    const connection = {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    };

    this.entityQueue = new Queue(SYNC_QUEUES.ENTITY, { connection });
    this.serviceQueue = new Queue(SYNC_QUEUES.SERVICE, { connection });
    this.nodeQueue = new Queue(SYNC_QUEUES.NODE, { connection });
    this.locationQueue = new Queue(SYNC_QUEUES.LOCATION, { connection });
    this.tradeInQueue = new Queue(SYNC_QUEUES.TRADE_IN, { connection });
    this.stage2Queue = new Queue(STAGE2_QUEUE, { connection });
    this.lookupQueue = new Queue(LOOKUP_QUEUE, { connection });
    this.deadLetterQueue = new Queue(DEAD_LETTER_QUEUE, { connection });

    this.queues = new Map([
      ['entity', this.entityQueue],
      ['service', this.serviceQueue],
      ['node', this.nodeQueue],
      ['location', this.locationQueue],
      ['trade_in', this.tradeInQueue],
      ['stage2', this.stage2Queue],
      ['lookup', this.lookupQueue],
      ['dead-letter', this.deadLetterQueue],
    ]);

    this.logger.log('QueueMonitorService initialized');
  }

  async onModuleDestroy() {
    await Promise.all([
      this.entityQueue.close(),
      this.serviceQueue.close(),
      this.nodeQueue.close(),
      this.locationQueue.close(),
      this.tradeInQueue.close(),
      this.stage2Queue.close(),
      this.lookupQueue.close(),
      this.deadLetterQueue.close(),
    ]);
  }

  /**
   * Job counts per queue. Queues are shared by all tenants, so unless the caller
   * may see every tenant (super admin) the counts cover only the caller's jobs.
   */
  async getAllQueueStats(
    tenantId: string,
    allTenants: boolean,
  ): Promise<QueueStats[]> {
    return Promise.all(
      [...this.queues].map(([name, queue]) =>
        allTenants
          ? this.getQueueStats(queue, name)
          : this.getTenantQueueStats(queue, name, tenantId),
      ),
    );
  }

  private async getQueueStats(queue: Queue, name: string): Promise<QueueStats> {
    const [waiting, active, completed, failed, delayed, isPaused] =
      await Promise.all([
        queue.getWaitingCount(),
        queue.getActiveCount(),
        queue.getCompletedCount(),
        queue.getFailedCount(),
        queue.getDelayedCount(),
        queue.isPaused(),
      ]);

    return {
      name,
      waiting,
      active,
      completed,
      failed,
      delayed,
      paused: isPaused,
    };
  }

  // BullMQ only counts per queue, so a tenant's counts come from reading the jobs.
  // Completed jobs are capped by DEFAULT_JOB_OPTIONS.removeOnComplete.
  private async getTenantQueueStats(
    queue: Queue,
    name: string,
    tenantId: string,
  ): Promise<QueueStats> {
    const countOwned = async (type: JobType) =>
      (await this.findOwnedJobs(queue, [type], tenantId)).length;
    const [waiting, active, completed, failed, delayed, isPaused] =
      await Promise.all([
        countOwned('waiting'),
        countOwned('active'),
        countOwned('completed'),
        countOwned('failed'),
        countOwned('delayed'),
        queue.isPaused(),
      ]);

    return {
      name,
      waiting,
      active,
      completed,
      failed,
      delayed,
      paused: isPaused,
    };
  }

  // Filters by tenant before any paging: other tenants' jobs would otherwise fill
  // the requested range and hide the caller's own
  private async findOwnedJobs(
    queue: Queue,
    types: JobType[],
    tenantId: string,
  ): Promise<Job[]> {
    const jobs = await queue.getJobs(types);
    // getJobs leaves undefined holes for jobs removed while it reads
    return jobs.filter((job): job is Job =>
      Boolean(job && this.isOwnedBy(job, tenantId)),
    );
  }

  /**
   * Get jobs from a specific queue by type
   */
  async getJobs(
    tenantId: string,
    queueName: string,
    type: JobType | JobType[] = ['failed', 'waiting', 'active'],
    start = 0,
    end = 50,
  ): Promise<JobInfo[]> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: queueName }),
      );
    }

    const types = Array.isArray(type) ? type : [type];
    // start/end are inclusive, as in BullMQ's getJobs
    const jobs = await this.findOwnedJobs(queue, types, tenantId);
    return jobs.slice(start, end + 1).map((job) => this.mapJobToInfo(job));
  }

  /**
   * Get a specific job by ID
   */
  async getJob(
    tenantId: string,
    queueName: string,
    jobId: string,
  ): Promise<JobInfo | null> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: queueName }),
      );
    }

    const job = await queue.getJob(jobId);
    return job && this.isOwnedBy(job, tenantId) ? this.mapJobToInfo(job) : null;
  }

  // Sync, Stage 2, lookup and dead-letter jobs carry the publishing tenant in their data
  private isOwnedBy(job: Job, tenantId: string): boolean {
    return (
      (job.data as { tenantId?: string } | undefined)?.tenantId === tenantId
    );
  }

  // Another tenant's job is reported exactly like a missing one
  private async getOwnedJob(
    queue: Queue,
    queueName: string,
    jobId: string,
    tenantId: string,
  ): Promise<Job> {
    const job = await queue.getJob(jobId);
    if (!job || !this.isOwnedBy(job, tenantId)) {
      throw new NotFoundException(
        apiError('queueJobNotFound', { id: jobId, queue: queueName }),
      );
    }
    return job;
  }

  private mapJobToInfo(job: Job): JobInfo {
    return {
      id: job.id || '',
      name: job.name,
      data: job.data as Record<string, unknown>,
      progress: typeof job.progress === 'number' ? job.progress : 0,
      attemptsMade: job.attemptsMade,
      failedReason: job.failedReason,
      timestamp: job.timestamp,
      finishedOn: job.finishedOn,
      processedOn: job.processedOn,
    };
  }

  /**
   * Retry a failed job
   */
  async retryJob(
    tenantId: string,
    queueName: string,
    jobId: string,
  ): Promise<JobInfo> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: queueName }),
      );
    }

    const job = await this.getOwnedJob(queue, queueName, jobId, tenantId);

    await job.retry();
    this.logger.log(`Retried job ${jobId} in queue ${queueName}`);

    // Get updated job info
    const updatedJob = await queue.getJob(jobId);
    return this.mapJobToInfo(updatedJob!);
  }

  /**
   * Retry all failed jobs in a queue
   */
  async retryAllFailed(
    tenantId: string,
    queueName: string,
  ): Promise<{ retriedCount: number }> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: queueName }),
      );
    }

    const failedJobs = (await queue.getJobs(['failed'])).filter((job) =>
      this.isOwnedBy(job, tenantId),
    );
    let retriedCount = 0;

    for (const job of failedJobs) {
      try {
        await job.retry();
        retriedCount++;
      } catch (error) {
        this.logger.warn(`Failed to retry job ${job.id}: ${error}`);
      }
    }

    this.logger.log(`Retried ${retriedCount} jobs in queue ${queueName}`);
    return { retriedCount };
  }

  /**
   * Remove a job from a queue
   */
  async removeJob(
    tenantId: string,
    queueName: string,
    jobId: string,
  ): Promise<void> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: queueName }),
      );
    }

    const job = await this.getOwnedJob(queue, queueName, jobId, tenantId);

    await job.remove();
    this.logger.log(`Removed job ${jobId} from queue ${queueName}`);
  }

  /**
   * Clean old jobs from a queue
   */
  async cleanQueue(
    queueName: string,
    status: 'completed' | 'failed',
    olderThanMs = 24 * 60 * 60 * 1000, // 24 hours default
  ): Promise<{ cleaned: number }> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: queueName }),
      );
    }

    const cleaned = await queue.clean(olderThanMs, 1000, status);
    this.logger.log(
      `Cleaned ${cleaned.length} ${status} jobs from queue ${queueName}`,
    );

    return { cleaned: cleaned.length };
  }

  /**
   * Pause a queue
   */
  async pauseQueue(queueName: string): Promise<void> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: queueName }),
      );
    }

    await queue.pause();
    this.logger.log(`Paused queue ${queueName}`);
  }

  /**
   * Resume a queue
   */
  async resumeQueue(queueName: string): Promise<void> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: queueName }),
      );
    }

    await queue.resume();
    this.logger.log(`Resumed queue ${queueName}`);
  }

  /**
   * Get failed jobs from dead-letter queue by tenant
   */
  async getDeadLetterJobsByTenant(
    tenantId: string,
    start = 0,
    end = 50,
  ): Promise<JobInfo[]> {
    const jobs = await this.findOwnedJobs(
      this.deadLetterQueue,
      ['waiting', 'failed'],
      tenantId,
    );
    return jobs.slice(start, end + 1).map((job) => this.mapJobToInfo(job));
  }

  /**
   * Move job from dead-letter queue back to original queue for retry
   */
  async reprocessDeadLetterJob(
    tenantId: string,
    jobId: string,
  ): Promise<JobInfo> {
    const job = await this.getOwnedJob(
      this.deadLetterQueue,
      'dead-letter',
      jobId,
      tenantId,
    );

    const data = job.data as { resourceType?: string };
    const targetQueueName = data.resourceType || 'entity';
    const targetQueue = this.queues.get(targetQueueName);

    if (!targetQueue) {
      throw new NotFoundException(
        apiError('queueNotFound', { queue: targetQueueName }),
      );
    }

    // Add to target queue with fresh retry attempts
    const newJob = await targetQueue.add(job.name, job.data, {
      ...DEFAULT_JOB_OPTIONS,
      jobId: `${job.id}-retry-${Date.now()}`,
    });

    // Remove from dead-letter queue
    await job.remove();

    this.logger.log(
      `Moved job ${jobId} from dead-letter to ${targetQueueName} queue`,
    );

    return this.mapJobToInfo(newJob);
  }
}
