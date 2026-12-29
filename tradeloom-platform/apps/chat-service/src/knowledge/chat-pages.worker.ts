import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Worker } from 'bullmq';
import {
  getErrorMessage,
  runInJobContext,
  alertOnFinalFailure,
} from '@app/shared';
import { CHAT_PAGES_QUEUE, ChatPageQueue, connection } from './chat-page-queue';
import type { ChatPageJob } from './chat-page-queue';
import { ChatWebPages } from './chat-web-pages';

const DAY_MS = 24 * 60 * 60 * 1000;
// Pages read at once: other shops' sites, so a slow one does not hold up the rest
const CONCURRENCY = 3;

/**
 * Reads the shop's web pages (ChatWebPages.read), and once a day queues every page due its
 * weekly read; a scheduler in Redis runs that once however many instances start
 */
@Injectable()
export class ChatPagesWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatPagesWorker.name);
  private worker?: Worker<ChatPageJob>;

  constructor(
    private readonly pages: ChatWebPages,
    private readonly queue: ChatPageQueue,
  ) {}

  async onModuleInit() {
    this.worker = new Worker<ChatPageJob>(
      CHAT_PAGES_QUEUE,
      (job) =>
        runInJobContext(job.data, async () => {
          const { tenantId, pageId } = job.data;
          if (tenantId && pageId) await this.pages.read(tenantId, pageId);
          else await this.pages.queueDue();
        }),
      { connection: connection(), concurrency: CONCURRENCY },
    );
    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure('chat-service', CHAT_PAGES_QUEUE, job, error),
    );
    this.worker.on('failed', (job, error) =>
      this.logger.warn({
        event: 'chat_page_job_failed',
        tenantId: job?.data.tenantId,
        pageId: job?.data.pageId,
        attempt: job?.attemptsMade,
        error: getErrorMessage(error),
      }),
    );
    await this.queue.queue.upsertJobScheduler(
      'daily',
      { every: DAY_MS },
      {
        name: 'chat.pages.due',
        data: {},
        opts: { removeOnComplete: true, removeOnFail: 50 },
      },
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
