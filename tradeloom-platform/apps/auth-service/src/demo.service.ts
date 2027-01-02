import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import {
  BillingEvents,
  DEMO_DAYS,
  DEMO_PLAN_KEY,
  MAX_ACTIVE_DEMOS,
  PrismaService,
  apiError,
  demoName,
  firstFreeSlug,
  getErrorMessage,
  getErrorStack,
  toSlug,
} from '@app/shared';
import type { CreateDemoDto, Demo, HandOverDemoDto } from '@app/shared';
import { TeamService } from './team.service';

const DAY_MS = 24 * 60 * 60 * 1000;

const demoSelect = {
  id: true,
  name: true,
  domain: true,
  createdAt: true,
  demoUntil: true,
  teamInvites: {
    select: { email: true, expiresAt: true },
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
} satisfies Prisma.TenantSelect;
type DemoRow = Prisma.TenantGetPayload<{ select: typeof demoSelect }>;

/** A demo: a shop with `demoUntil` set (a handed-over shop has it cleared) */
const isDemo = { demoUntil: { not: null } } satisfies Prisma.TenantWhereInput;

/**
 * Demo shops (docs/design/go-to-market.md → M3), the operator's only: a shop made from a
 * prospect's website, approved, with no people, on the Demo plan, deleted after DEMO_DAYS
 * unless handed over (tenant-service deletes it). Hand over invites the prospect as its
 * owner (TeamService); accepting the invitation ends the demo (TeamService.accept) and
 * starts the plan chosen here (billing-service). Owns Tenant.demoUntil while the shop is a
 * demo; the shop's knowledge (its web pages) is chat-service's.
 */
@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly team: TeamService,
    private readonly billing: BillingEvents,
  ) {}

  async list(): Promise<Demo[]> {
    const rows = await this.prisma.tenant.findMany({
      where: isDemo,
      select: demoSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      // MAX_ACTIVE_DEMOS caps how many there are
      take: MAX_ACTIVE_DEMOS * 2,
    });
    return rows.map(toDemo);
  }

  async create(dto: CreateDemoDto, now = new Date()): Promise<Demo> {
    const active = await this.prisma.tenant.count({ where: isDemo });
    if (active >= MAX_ACTIVE_DEMOS) {
      throw new ConflictException(
        apiError('demoLimit', { max: MAX_ACTIVE_DEMOS }),
      );
    }
    const plan = await this.prisma.plan.findUnique({
      where: { key: DEMO_PLAN_KEY },
      select: { features: true, monthlyMessages: true, chatServices: true },
    });
    if (!plan) {
      throw new ConflictException(apiError('demoPlanMissing'));
    }
    const name = demoName(dto.website, dto.name);
    const base = toSlug(name) || 'demo';
    const taken = await this.prisma.tenant.findMany({
      where: { slug: { startsWith: base } },
      select: { slug: true },
    });
    const tenant = await this.prisma.tenant.create({
      data: {
        name,
        slug: firstFreeSlug(
          base,
          taken.map((row) => row.slug),
        ),
        domain: new URL(dto.website).origin,
        // Nobody signs in until the hand-over is accepted; approved so the owner can then
        approval: 'approved',
        reviewedAt: now,
        demoUntil: new Date(now.getTime() + DEMO_DAYS * DAY_MS),
        features: plan.features,
        chatMessages: plan.monthlyMessages,
        chatServices: plan.chatServices,
      },
      select: demoSelect,
    });
    this.logger.log({ event: 'demo_created', tenantId: tenant.id });
    await this.tellBilling({ kind: 'demo_created', tenantId: tenant.id });
    return toDemo(tenant);
  }

  /**
   * Invites the prospect as the shop's owner (an admin; the shop's first person) with the
   * plan they get when they accept. A new hand-over replaces an open one. The operator's
   * own user sends it, so the email says "an admin" invited them.
   */
  async handOver(
    tenantId: string,
    operatorId: string,
    dto: HandOverDemoDto,
  ): Promise<Demo> {
    await this.findDemo(tenantId);
    const plan = await this.prisma.plan.findFirst({
      where: { key: dto.plan, offered: true },
      select: { key: true },
    });
    if (!plan) {
      throw new BadRequestException(
        apiError('planNotOfferedForHandOver', { plan: dto.plan }),
      );
    }
    await this.prisma.teamInvite.deleteMany({ where: { tenantId } });
    const invite = await this.team.invite(tenantId, operatorId, {
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      role: UserRole.TENANT_ADMIN,
    });
    // An earlier hand-over accepted meanwhile made the shop real: no operator's invitation there
    const stillDemo = await this.prisma.tenant.count({
      where: { id: tenantId, ...isDemo },
    });
    if (!stillDemo) {
      await this.prisma.teamInvite.deleteMany({
        where: { id: invite.id, tenantId },
      });
      throw new NotFoundException(apiError('demoNotFound'));
    }
    this.logger.log({ event: 'demo_handed_over', tenantId, plan: plan.key });
    await this.tellBilling({
      kind: 'demo_plan_chosen',
      tenantId,
      plan: plan.key,
    });
    return toDemo(await this.findDemo(tenantId));
  }

  /**
   * Keeps the demo DEMO_DAYS from now (never shortens it): for a demo whose link waits to
   * be sent. Pressed twice it gives no more, so a demo is never kept more than DEMO_DAYS
   * past the operator's last decision to keep it (docs/design/personal-data.md).
   */
  async extend(tenantId: string, now = new Date()): Promise<Demo> {
    const demo = await this.findDemo(tenantId);
    const until = new Date(now.getTime() + DEMO_DAYS * DAY_MS);
    // A hand-over accepted meanwhile cleared demoUntil: then nothing is written
    if (demo.demoUntil && demo.demoUntil < until) {
      await this.prisma.tenant.updateMany({
        where: { id: tenantId, ...isDemo },
        data: { demoUntil: until },
      });
      this.logger.log({ event: 'demo_extended', tenantId });
    }
    return toDemo(await this.findDemo(tenantId));
  }

  private async findDemo(tenantId: string): Promise<DemoRow> {
    const demo = await this.prisma.tenant.findFirst({
      where: { id: tenantId, ...isDemo },
      select: demoSelect,
    });
    if (!demo) throw new NotFoundException(apiError('demoNotFound'));
    return demo;
  }

  /**
   * After the write: a lost event leaves the demo without its subscription or plan, which
   * the operator sets on the Shops screen once it is handed over; the demo itself stands.
   */
  private async tellBilling(
    event: Parameters<BillingEvents['publish']>[0],
  ): Promise<void> {
    try {
      await this.billing.publish(event);
    } catch (error) {
      this.logger.error(
        {
          event: 'billing_demo_event_failed',
          kind: event.kind,
          tenantId: event.tenantId,
          error: getErrorMessage(error),
        },
        getErrorStack(error),
      );
    }
  }
}

function toDemo(row: DemoRow): Demo {
  const invite = row.teamInvites[0];
  return {
    tenantId: row.id,
    name: row.name,
    website: row.domain ?? '',
    createdAt: row.createdAt.toISOString(),
    // Only demos are read here
    demoUntil: (row.demoUntil ?? row.createdAt).toISOString(),
    handOver: invite
      ? { email: invite.email, expiresAt: invite.expiresAt.toISOString() }
      : null,
  };
}
