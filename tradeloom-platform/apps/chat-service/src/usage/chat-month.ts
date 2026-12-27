import type { Prisma } from '@prisma/client';
import { shopMonth } from '@app/shared';
import type { PrismaService } from '@app/shared';

// "2026-12" on the shop's clock (Stockholm), the month usage, the allowance, extra
// messages and statistics are counted in; billing-service's packs use the same (shopMonth)
export const usageMonth = (at: Date = new Date()) => shopMonth(at);

/** The statistics a website event adds to (ChatMonth, plain numbers) */
export type MonthCounts = Partial<
  Record<
    | 'conversations'
    | 'notAnswered'
    | 'handedOff'
    | 'overAllowance'
    | 'leads'
    | 'leadsContacted',
    number
  >
>;

/** Adds to the shop's month (created at the first event); call inside the event's transaction */
export async function countMonth(
  client: Prisma.TransactionClient,
  tenantId: string,
  counts: MonthCounts,
  at: Date = new Date(),
): Promise<void> {
  const added = Object.entries(counts).filter(([, value]) => value);
  if (added.length === 0) return;
  const month = usageMonth(at);
  await client.chatMonth.upsert({
    where: { tenantId_month: { tenantId, month } },
    create: { tenantId, month, ...Object.fromEntries(added) },
    update: Object.fromEntries(
      added.map(([column, value]) => [column, { increment: value }]),
    ),
  });
}

/** Messages the model answered for the shop this month (every model, Try it included) */
export async function monthMessages(
  prisma: PrismaService,
  tenantId: string,
  month: string = usageMonth(),
): Promise<number> {
  const total = await prisma.chatUsage.aggregate({
    where: { tenantId, month },
    _sum: { messages: true },
  });
  return total._sum.messages ?? 0;
}

/**
 * The month's allowance: the plan's monthly messages (Tenant.chatMessages) and the extra
 * messages bought for that month (billing-service's MessagePack; read, never written)
 */
export async function monthAllowance(
  prisma: PrismaService,
  tenantId: string,
  chatMessages: number,
  month: string = usageMonth(),
): Promise<number> {
  const packs = await prisma.messagePack.aggregate({
    where: { tenantId, month },
    _sum: { messages: true },
  });
  return chatMessages + (packs._sum.messages ?? 0);
}
