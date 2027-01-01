import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  addMonths,
  PrismaService,
  REDIS_CONFIG,
  alertOnFinalFailure,
} from '@app/shared';
import { usageMonth } from '../usage/chat-month';

const connection = () => ({
  host: REDIS_CONFIG.host,
  port: REDIS_CONFIG.port,
  password: REDIS_CONFIG.password,
});

// chat-service's own queue for its daily job; nothing else queues on it
const RETENTION_QUEUE = 'chat-retention';
const DAY_MS = 24 * 60 * 60 * 1000;
// Without settings a shop keeps conversations this long (DEFAULT_CHAT_SETTINGS)
const DEFAULT_DAYS = 90;
// Usage counts have no text and are kept a year (docs/design/chatbot.md § 7)
const USAGE_MONTHS = 12;

/**
 * Deletes, once a day, every shop's conversations older than its conversationDays (after
 * the last message, or a later status change of its lead; the lead goes with it) and
 * usage counts and statistics older than a year. Each row is judged by its own
 * shop's setting; a scheduler in Redis runs it once however many instances start.
 */
@Injectable()
export class ChatRetentionWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatRetentionWorker.name);
  private readonly queue = new Queue(RETENTION_QUEUE, {
    connection: connection(),
  });
  private worker?: Worker;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    this.worker = new Worker(RETENTION_QUEUE, () => this.deleteOld(), {
      connection: connection(),
    });
    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure('chat-service', RETENTION_QUEUE, job, error),
    );
    await this.queue.upsertJobScheduler(
      'daily',
      { every: DAY_MS },
      {
        name: 'chat.retention',
        opts: { removeOnComplete: true, removeOnFail: 50 },
      },
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue.close();
  }

  async deleteOld(at: Date = new Date()): Promise<void> {
    const conversations = await this.prisma.$executeRaw`
      DELETE FROM "ChatConversation" c
      WHERE GREATEST(c."lastMessageAt", (
        SELECT MAX(l."statusChangedAt") FROM "ChatLead" l WHERE l."conversationId" = c."id"
      )) < ${at}::timestamp - make_interval(days => COALESCE(
        (SELECT s."conversationDays" FROM "ChatSettings" s WHERE s."tenantId" = c."tenantId"),
        ${DEFAULT_DAYS}))`;
    const beforeMonth = {
      month: { lt: addMonths(usageMonth(at), -USAGE_MONTHS) },
    };
    // A handed-over demo's link and its requests (go-to-market.md → M3b): the link's work is
    // done and the prospect is now the shop's owner; a deleted demo takes both with it
    const handedOver = { tenant: { demoUntil: null } };
    const [usage, statistics, demoInterests] = await Promise.all([
      this.prisma.chatUsage.deleteMany({ where: beforeMonth }),
      this.prisma.chatMonth.deleteMany({ where: beforeMonth }),
      this.prisma.chatDemoInterest.deleteMany({ where: handedOver }),
      this.prisma.chatDemoLink.deleteMany({ where: handedOver }),
    ]);
    this.logger.log({
      event: 'chat_retention_done',
      conversations,
      usageRows: usage.count,
      statisticsRows: statistics.count,
      demoInterests: demoInterests.count,
    });
  }
}
