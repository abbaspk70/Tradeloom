import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { Queue, Job, JobType } from 'bullmq';
import {
  SYNC_QUEUES,
  DEAD_LETTER_QUEUE,
  REDIS_CONFIG,
  DEFAULT_JOB_OPTIONS,
} from '@app/shared';

export interface QueueStats {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: boolean;
}

export interface JobInfo {
  id: string;
  name: string;
  data: Record<string, unknown>;
  progress: number;
  attemptsMade: number;
  failedReason?: string;
  timestamp: number;
  finishedOn?: number;
  processedOn?: number;
}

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
    this.deadLetterQueue = new Queue(DEAD_LETTER_QUEUE, { connection });

    this.queues = new Map([
      ['entity', this.entityQueue],
      ['service', this.serviceQueue],
      ['node', this.nodeQueue],
      ['dead-letter', this.deadLetterQueue],
    ]);

    this.logger.log('QueueMonitorService initialized');
  }

  async onModuleDestroy() {
    await Promise.all([
      this.entityQueue.close(),
      this.serviceQueue.close(),
      this.nodeQueue.close(),
      this.deadLetterQueue.close(),
    ]);
  }

  /**
   * Get all queue statistics
   */
  async getAllQueueStats(): Promise<QueueStats[]> {
    const stats: QueueStats[] = [];

    for (const [name, queue] of this.queues) {
      const queueStats = await this.getQueueStats(queue, name);
      stats.push(queueStats);
    }

    return stats;
  }

  /**
   * Get statistics for a specific queue
   */
  async getQueueStats(queue: Queue, name: string): Promise<QueueStats> {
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
      throw new NotFoundException(`Queue ${queueName} not found`);
    }

    const types = Array.isArray(type) ? type : [type];
    const jobs = await queue.getJobs(types, start, end);

    // Queues are shared by all tenants; the range is applied before this filter
    return jobs
      .filter((job) => this.isOwnedBy(job, tenantId))
      .map((job) => this.mapJobToInfo(job));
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
      throw new NotFoundException(`Queue ${queueName} not found`);
    }

    const job = await queue.getJob(jobId);
    return job && this.isOwnedBy(job, tenantId) ? this.mapJobToInfo(job) : null;
  }

  // Sync and dead-letter jobs carry the publishing tenant in their data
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
        `Job ${jobId} not found in queue ${queueName}`,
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
      throw new NotFoundException(`Queue ${queueName} not found`);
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
      throw new NotFoundException(`Queue ${queueName} not found`);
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
      throw new NotFoundException(`Queue ${queueName} not found`);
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
      throw new NotFoundException(`Queue ${queueName} not found`);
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
      throw new NotFoundException(`Queue ${queueName} not found`);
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
      throw new NotFoundException(`Queue ${queueName} not found`);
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
    const jobs = await this.deadLetterQueue.getJobs(
      ['waiting', 'failed'],
      start,
      end,
    );

    return jobs
      .filter((job) => this.isOwnedBy(job, tenantId))
      .map((job) => this.mapJobToInfo(job));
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
      throw new NotFoundException(`Target queue ${targetQueueName} not found`);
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
