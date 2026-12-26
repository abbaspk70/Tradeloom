import { Injectable } from '@nestjs/common';
import { CHAT_STATISTICS_MONTHS, PrismaService } from '@app/shared';
import type { ChatStatisticsResponse } from '@app/shared';
import { monthAllowance, usageMonth } from './chat-month';

/** The last `count` months, this one first ("2026-12", "2026-11", …) */
export function lastMonths(count: number, now: Date = new Date()): string[] {
  return Array.from({ length: count }, (_, back) =>
    usageMonth(
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)),
    ),
  );
}

/**
 * The chat's Usage tab (docs/design/chatbot.md § 6, § 7): per month the messages answered
 * (ChatUsage, as the allowance counts them) and the website's numbers (ChatMonth).
 */
@Injectable()
export class ChatStatisticsService {
  constructor(private readonly prisma: PrismaService) {}

  async statistics(tenantId: string): Promise<ChatStatisticsResponse> {
    const months = lastMonths(CHAT_STATISTICS_MONTHS);
    const inRange = { tenantId, month: { in: months } };
    const [tenant, usage, stats] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { chatMessages: true },
      }),
      this.prisma.chatUsage.groupBy({
        by: ['month'],
        where: inRange,
        _sum: { messages: true },
      }),
      this.prisma.chatMonth.findMany({ where: inRange }),
    ]);
    const answered = new Map(
      usage.map((row) => [row.month, row._sum.messages ?? 0]),
    );
    const byMonth = new Map(stats.map((row) => [row.month, row]));
    return {
      allowance: await monthAllowance(
        this.prisma,
        tenantId,
        tenant.chatMessages,
      ),
      months: months.map((month) => {
        const row = byMonth.get(month);
        return {
          month,
          answered: answered.get(month) ?? 0,
          conversations: row?.conversations ?? 0,
          notAnswered: row?.notAnswered ?? 0,
          handedOff: row?.handedOff ?? 0,
          overAllowance: row?.overAllowance ?? 0,
          leads: row?.leads ?? 0,
          leadsContacted: row?.leadsContacted ?? 0,
        };
      }),
    };
  }
}
