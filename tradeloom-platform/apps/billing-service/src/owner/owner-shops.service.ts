import { Injectable } from '@nestjs/common';
import {
  PrismaService,
  pageArgs,
  shopPlanSelect,
  toPage,
  toShopPlan,
} from '@app/shared';
import type { OwnerShop, OwnerShopPage, OwnerShopsQuery } from '@app/shared';
import { Prisma } from '@prisma/client';
import { chatMonth } from '../packs/message-pack.service';

// The owner area's Shops screen (docs/design/billing.md § 1): every shop, for Tradeloom's
// operator only (super admin, checked at the gateway). Read-only. Subscriptions and the
// allowance are this service's; shops and their people (auth-service) and the chat's
// monthly usage (chat-service) are read here as a report and never written.

const ownerShopSelect = {
  id: true,
  name: true,
  slug: true,
  domain: true,
  isActive: true,
  approval: true,
  features: true,
  chatMessages: true,
  createdAt: true,
  subscription: { select: shopPlanSelect },
  users: {
    where: { isOwner: true },
    select: { firstName: true, lastName: true, email: true },
  },
  _count: { select: { users: true } },
} satisfies Prisma.TenantSelect;
type OwnerShopRow = Prisma.TenantGetPayload<{ select: typeof ownerShopSelect }>;

@Injectable()
export class OwnerShopsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    query: OwnerShopsQuery,
    now: Date = new Date(),
  ): Promise<OwnerShopPage> {
    const where = shopsWhere(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({
        where,
        select: ownerShopSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.tenant.count({ where }),
    ]);
    const tenantIds = rows.map((row) => row.id);
    const month = chatMonth(now);
    const [lastSignIns, usage, packs] = await Promise.all([
      this.lastSignIns(tenantIds),
      this.monthMessages(tenantIds, month),
      this.monthPacks(tenantIds, month),
    ]);
    return toPage(
      rows.map((row) =>
        toOwnerShop(
          row,
          lastSignIns.get(row.id) ?? null,
          usage.get(row.id) ?? 0,
          packs.get(row.id) ?? 0,
        ),
      ),
      total,
      query,
    );
  }

  private async lastSignIns(tenantIds: string[]): Promise<Map<string, Date>> {
    if (tenantIds.length === 0) return new Map();
    const groups = await this.prisma.user.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: tenantIds } },
      _max: { lastLoginAt: true },
    });
    return new Map(
      groups.flatMap((group) =>
        group._max.lastLoginAt
          ? [[group.tenantId, group._max.lastLoginAt]]
          : [],
      ),
    );
  }

  /** Messages answered this month, every model, as the allowance counts them */
  private async monthMessages(
    tenantIds: string[],
    month: string,
  ): Promise<Map<string, number>> {
    if (tenantIds.length === 0) return new Map();
    const groups = await this.prisma.chatUsage.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: tenantIds }, month },
      _sum: { messages: true },
    });
    return new Map(
      groups.map((group) => [group.tenantId, group._sum.messages ?? 0]),
    );
  }

  /** Extra messages bought for this month (MessagePack) */
  private async monthPacks(
    tenantIds: string[],
    month: string,
  ): Promise<Map<string, number>> {
    if (tenantIds.length === 0) return new Map();
    const groups = await this.prisma.messagePack.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: tenantIds }, month },
      _sum: { messages: true },
    });
    return new Map(
      groups.map((group) => [group.tenantId, group._sum.messages ?? 0]),
    );
  }
}

function shopsWhere(query: OwnerShopsQuery): Prisma.TenantWhereInput {
  // Demos have their own list (go-to-market.md M3) until handed over
  const where: Prisma.TenantWhereInput = { demoUntil: null };
  if (query.approval) where.approval = query.approval;
  if (query.state) where.subscription = { state: query.state };
  if (query.search) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    where.OR = [
      { name: contains },
      { slug: contains },
      { domain: contains },
      { users: { some: { email: contains } } },
    ];
  }
  return where;
}

function toOwnerShop(
  row: OwnerShopRow,
  lastActiveAt: Date | null,
  chatMessages: number,
  packMessages: number,
): OwnerShop {
  const owner = row.users[0] ?? null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    domain: row.domain,
    isActive: row.isActive,
    approval: row.approval,
    features: row.features,
    createdAt: row.createdAt.toISOString(),
    plan: row.subscription ? toShopPlan(row.subscription) : null,
    owner,
    people: row._count.users,
    lastActiveAt: lastActiveAt?.toISOString() ?? null,
    chatMessages,
    // The plan's and this month's extra messages, as the chat counts them
    chatAllowance: row.features.includes('chat')
      ? row.chatMessages + packMessages
      : null,
  };
}
