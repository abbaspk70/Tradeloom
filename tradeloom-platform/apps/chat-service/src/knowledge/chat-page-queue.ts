import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { REDIS_CONFIG, withCorrelationId } from '@app/shared';

export const connection = () => ({
  host: REDIS_CONFIG.host,
  port: REDIS_CONFIG.port,
  password: REDIS_CONFIG.password,
});

// chat-service's own queue for reading the shop's web pages; nothing else queues on it
export const CHAT_PAGES_QUEUE = 'chat-pages';

/**
 * A page to read: `pageId` of `tenantId`. Without pageId: the weekly round of every shop.
 * `priceList`: the shop's price list from a link (`applyRemovals`: a held read applied), or
 * with `all` the nightly round of every shop's (docs/design/chatbot.md L6)
 */
export type ChatPageJob =
  | { tenantId?: string; pageId?: string; priceList?: undefined }
  | { priceList: 'all' }
  | { priceList: 'one'; tenantId: string; applyRemovals: boolean };

// A failed read is stored on the page (its error); a retry is only for a crash in between
export const PAGE_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: 50,
};

/** Queues reads of web pages (ChatPagesWorker runs them) */
@Injectable()
export class ChatPageQueue implements OnModuleDestroy {
  readonly queue = new Queue<ChatPageJob>(CHAT_PAGES_QUEUE, {
    connection: connection(),
  });

  async read(tenantId: string, pageIds: string[]): Promise<void> {
    if (pageIds.length === 0) return;
    const minute = Math.floor(Date.now() / 60_000);
    await this.queue.addBulk(
      pageIds.map((pageId) => ({
        name: 'chat.page.read',
        data: withCorrelationId<ChatPageJob>({ tenantId, pageId }),
        // One read per page and minute (a kept failed job does not block the next)
        opts: { ...PAGE_JOB_OPTIONS, jobId: `page-${pageId}-${minute}` },
      })),
    );
  }

  /** Reads a shop's price list; once per shop and minute (a second click waits for the first) */
  async readPriceList(tenantId: string, applyRemovals: boolean): Promise<void> {
    const minute = Math.floor(Date.now() / 60_000);
    await this.queue.add(
      'chat.price_list.read',
      withCorrelationId<ChatPageJob>({
        priceList: 'one',
        tenantId,
        applyRemovals,
      }),
      { ...PAGE_JOB_OPTIONS, jobId: `price-list-${tenantId}-${minute}` },
    );
  }

  /** The nightly round: one read per shop and day (a scheduler firing twice reads once) */
  async readPriceLists(tenantIds: string[], day: string): Promise<void> {
    await this.queue.addBulk(
      tenantIds.map((tenantId) => ({
        name: 'chat.price_list.read',
        data: withCorrelationId<ChatPageJob>({
          priceList: 'one',
          tenantId,
          applyRemovals: false,
        }),
        opts: { ...PAGE_JOB_OPTIONS, jobId: `price-list-${tenantId}-${day}` },
      })),
    );
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
