import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { TenantFeature, UserRole } from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import {
  EmailOutbox,
  PrismaService,
  REDIS_CONFIG,
  SHOP_TIME_ZONE,
  addDays,
  getErrorMessage,
  getErrorStack,
  shopDate,
  shopMidnight,
  shopWeekday,
  uiLanguageOf,
  type EmailData,
  alertOnFinalFailure,
} from '@app/shared';
import { monthAllowance, monthMessages, usageMonth } from './chat-month';

const connection = () => ({
  host: REDIS_CONFIG.host,
  port: REDIS_CONFIG.port,
  password: REDIS_CONFIG.password,
});

// chat-service's own queue for the Monday job; nothing else queues on it
const SUMMARY_QUEUE = 'chat-weekly-summary';
// Monday morning on the shop's clock, after the week it counts has ended
const SUMMARY_SCHEDULE = { pattern: '0 7 * * 1', tz: SHOP_TIME_ZONE };

/**
 * The week before `at` on the shop's clock: Monday 00:00 to Monday 00:00 (a week with a
 * clock change is 167 or 169 hours), and its first and last day
 */
export function summaryWeek(at: Date): {
  start: Date;
  end: Date;
  from: string;
  to: string;
} {
  const thisMonday = addDays(shopDate(at), -shopWeekday(at));
  const lastMonday = addDays(thisMonday, -7);
  return {
    start: shopMidnight(lastMonday),
    end: shopMidnight(thisMonday),
    from: lastMonday,
    to: addDays(thisMonday, -1),
  };
}

type WeekCounts = Pick<
  EmailData['chat_weekly_summary'],
  'conversations' | 'answered' | 'notAnswered' | 'leads' | 'booked'
>;

/** Worth an email: a website conversation or a lead in the week (Try it alone is not) */
export const hadVisitors = (counts: WeekCounts) =>
  counts.conversations > 0 || counts.leads > 0;

/**
 * The weekly summary (docs/design/chatbot.md L1): every Monday, each shop with the chat and
 * the summary switched on (ChatSettings.weeklySummary) whose website had visitors last week
 * gets last week's counts by email, to each active admin. Counts only, never what a visitor
 * wrote. Once per shop, week and admin (`onceKey`); a scheduler in Redis runs it once however
 * many instances start, and a shop that fails is logged and skipped.
 */
@Injectable()
export class ChatWeeklySummary implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatWeeklySummary.name);
  private readonly queue = new Queue(SUMMARY_QUEUE, {
    connection: connection(),
  });
  private worker?: Worker;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: EmailOutbox,
  ) {}

  async onModuleInit() {
    this.worker = new Worker(SUMMARY_QUEUE, () => this.sendAll(), {
      connection: connection(),
    });
    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure('chat-service', SUMMARY_QUEUE, job, error),
    );
    await this.queue.upsertJobScheduler('weekly', SUMMARY_SCHEDULE, {
      name: 'chat.weekly_summary',
      opts: { removeOnComplete: true, removeOnFail: 50 },
    });
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue.close();
  }

  async sendAll(at: Date = new Date()): Promise<void> {
    const week = summaryWeek(at);
    // Shops with the chat answering (not only taking contact requests) and the summary on;
    // a shop without settings has never switched its chat on
    const shops = await this.prisma.tenant.findMany({
      where: {
        isActive: true,
        chatContactOnly: false,
        features: { has: TenantFeature.chat },
        chatSettings: { weeklySummary: true },
      },
      select: { id: true, name: true, chatMessages: true },
    });
    let sent = 0;
    let failed = 0;
    for (const shop of shops) {
      try {
        if (await this.sendOne(shop, week, at)) sent++;
      } catch (error: unknown) {
        failed++;
        this.logger.error(
          {
            event: 'chat_weekly_summary_failed',
            tenantId: shop.id,
            error: getErrorMessage(error),
          },
          getErrorStack(error),
        );
      }
    }
    this.logger.log({
      event: 'chat_weekly_summary_done',
      week: week.from,
      shops: shops.length,
      sent,
      failed,
    });
  }

  /** True when the shop's admins were emailed */
  private async sendOne(
    shop: { id: string; name: string; chatMessages: number },
    week: ReturnType<typeof summaryWeek>,
    at: Date,
  ): Promise<boolean> {
    const tenantId = shop.id;
    const counts = await this.weekCounts(tenantId, week.start, week.end);
    if (!hadVisitors(counts)) return false;
    const month = usageMonth(at);
    const [messages, allowance, profile, admins] = await Promise.all([
      monthMessages(this.prisma, tenantId, month),
      monthAllowance(this.prisma, tenantId, shop.chatMessages, month),
      // Read-only: the shop's name as its customers know it (tenant-service's table)
      this.prisma.businessProfile.findUnique({
        where: { tenantId },
        select: { name: true },
      }),
      // Read-only: the shop's admins (auth-service's table), within the shop
      this.prisma.user.findMany({
        where: { tenantId, role: UserRole.TENANT_ADMIN, isActive: true },
        select: { id: true, email: true, language: true },
      }),
    ]);
    if (admins.length === 0) {
      this.logger.warn({ event: 'chat_weekly_summary_no_admin', tenantId });
      return false;
    }
    const data: EmailData['chat_weekly_summary'] = {
      shopName: profile?.name ?? shop.name,
      from: week.from,
      to: week.to,
      ...counts,
      month,
      messages,
      allowance,
    };
    for (const admin of admins) {
      await this.outbox.queue({
        tenantId,
        kind: 'chat_weekly_summary',
        to: admin.email,
        // Each admin's language, else the shop's (docs/design/languages.md, step 3)
        language: uiLanguageOf(admin.language),
        data,
        ref: { resourceType: 'chat_week', resourceId: week.from },
        // The user's id, never the address: a rerun of the week sends nothing twice
        onceKey: `chat_weekly_summary:${week.from}:${admin.id}`,
      });
    }
    this.logger.log({
      event: 'chat_weekly_summary',
      tenantId,
      week: week.from,
      admins: admins.length,
    });
    return true;
  }

  /** The website's week: Try it is not counted (the shop's own questions) */
  private async weekCounts(
    tenantId: string,
    start: Date,
    end: Date,
  ): Promise<WeekCounts> {
    const inWeek = { gte: start, lt: end };
    const website = { channel: 'widget' as const };
    const [conversations, answered, notAnswered, leads, booked] =
      await Promise.all([
        this.prisma.chatConversation.count({
          where: { tenantId, ...website, createdAt: inWeek },
        }),
        this.prisma.chatMessage.count({
          where: {
            tenantId,
            role: 'assistant',
            createdAt: inWeek,
            conversation: website,
          },
        }),
        this.prisma.chatMessage.count({
          where: {
            tenantId,
            role: 'assistant',
            notAnswered: true,
            createdAt: inWeek,
            conversation: website,
          },
        }),
        this.prisma.chatLead.count({ where: { tenantId, createdAt: inWeek } }),
        this.prisma.chatLead.count({ where: { tenantId, bookedAt: inWeek } }),
      ]);
    return { conversations, answered, notAnswered, leads, booked };
  }
}
