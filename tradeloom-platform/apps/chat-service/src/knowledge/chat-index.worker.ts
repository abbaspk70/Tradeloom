import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  CHAT_INDEX_QUEUE,
  DEFAULT_JOB_OPTIONS,
  REDIS_CONFIG,
  getErrorMessage,
  runInJobContext,
  withCorrelationId,
  alertOnFinalFailure,
} from '@app/shared';
import type { ChatIndexJob } from '@app/shared';
import { ChatIndexService } from './chat-index.service';

const connection = () => ({
  host: REDIS_CONFIG.host,
  port: REDIS_CONFIG.port,
  password: REDIS_CONFIG.password,
});

/**
 * Takes the chat-index queue's notes (EventBusService.noteForChat) and updates the
 * shop's knowledge copy. One job at a time: a rebuild and a record's update replace
 * overlapping rows. Also queues a shop's rebuild (the screen's button, chat switched on).
 */
@Injectable()
export class ChatIndexWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatIndexWorker.name);
  private readonly queue = new Queue<ChatIndexJob>(CHAT_INDEX_QUEUE, {
    connection: connection(),
  });
  private worker?: Worker<ChatIndexJob>;

  constructor(private readonly index: ChatIndexService) {}

  onModuleInit() {
    this.worker = new Worker<ChatIndexJob>(
      CHAT_INDEX_QUEUE,
      (job) => runInJobContext(job.data, () => this.index.index(job.data)),
      { connection: connection(), concurrency: 1 },
    );
    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure('chat-service', CHAT_INDEX_QUEUE, job, error),
    );
    this.worker.on('failed', (job, error) =>
      this.logger.warn({
        event: 'chat_index_failed',
        tenantId: job?.data.tenantId,
        target: job?.data.target,
        resourceId: job?.data.resourceId,
        attempt: job?.attemptsMade,
        error: getErrorMessage(error),
      }),
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue.close();
  }

  /** Rebuilds the shop's whole copy; requests within a second share one job */
  async requestRebuild(tenantId: string): Promise<{ queued: true }> {
    const job: ChatIndexJob = { tenantId, target: 'all' };
    await this.queue.add('chat.all', withCorrelationId(job), {
      ...DEFAULT_JOB_OPTIONS,
      removeOnComplete: true,
      jobId: `${tenantId}-all-rebuild-${Math.floor(Date.now() / 1000)}`,
    });
    return { queued: true };
  }
}
