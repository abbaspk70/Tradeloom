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
  SHOP_TIME_ZONE,
} from '@app/shared';
import { CHAT_PAGES_QUEUE, ChatPageQueue, connection } from './chat-page-queue';
import type { ChatPageJob } from './chat-page-queue';
import { ChatWebPages } from './chat-web-pages';
import { ChatPriceLists } from './chat-price-lists';

const DAY_MS = 24 * 60 * 60 * 1000;
const PRICE_LIST_SCHEDULE = { pattern: '0 4 * * *', tz: SHOP_TIME_ZONE };
// Pages read at once: other shops' sites, so a slow one does not hold up the rest
const CONCURRENCY = 3;

/**
 * Reads the shop's web pages (ChatWebPages.read), and once a day queues every page due its
 * weekly read; reads the shop's price list from a link (ChatPriceLists.read), every night at
 * 04:00 on the shop's clock. Schedulers in Redis run each once however many instances start
 */
@Injectable()
export class ChatPagesWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatPagesWorker.name);
  private worker?: Worker<ChatPageJob>;

  constructor(
    private readonly pages: ChatWebPages,
    private readonly priceLists: ChatPriceLists,
    private readonly queue: ChatPageQueue,
  ) {}

  async onModuleInit() {
    this.worker = new Worker<ChatPageJob>(
      CHAT_PAGES_QUEUE,
      (job) =>
        runInJobContext(job.data, async () => {
          const data = job.data;
          if (data.priceList === 'all') await this.priceLists.queueAll();
          else if (data.priceList === 'one') {
            await this.priceLists.read(data.tenantId, data.applyRemovals);
          } else if (data.tenantId && data.pageId) {
            await this.pages.read(data.tenantId, data.pageId);
          } else await this.pages.queueDue();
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
        tenantId: job && 'tenantId' in job.data ? job.data.tenantId : undefined,
        pageId: job && 'pageId' in job.data ? job.data.pageId : undefined,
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
    // Price lists at night on the shop's clock, before the day's visitors
    await this.queue.queue.upsertJobScheduler(
      'price-lists',
      PRICE_LIST_SCHEDULE,
      {
        name: 'chat.price_lists.due',
        data: { priceList: 'all' },
        opts: { removeOnComplete: true, removeOnFail: 50 },
      },
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
