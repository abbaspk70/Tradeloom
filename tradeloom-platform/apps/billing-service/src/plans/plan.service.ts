import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService, refuseDeleteInUse } from '@app/shared';
import type {
  CreatePlanDto,
  OfferedPlan,
  OwnerPlan,
  PlanPriceInput,
  ReorderPlansDto,
  SavePlanDto,
  SetPlanPricesDto,
} from '@app/shared';
import { Prisma } from '@prisma/client';
import { HOLDING_STATES, grantsFor } from '../subscriptions/plan-grants';
import { StripeCatalogService } from '../stripe/stripe-catalog.service';

// Plans and their prices as data (docs/design/billing.md § 2): the owner's Plans screen
// and the signup page. A plan's features and messages apply to every shop on it at once;
// a new amount is a new current price and the old row stays (Stripe never changes one).

const planInclude = {
  prices: {
    // The plan's own prices; a shop's own (tenantId set) are listed with that shop
    where: { current: true, tenantId: null },
    select: { currency: true, interval: true, amount: true },
    orderBy: [{ currency: 'asc' }, { interval: 'asc' }],
  },
  _count: { select: { subscriptions: true } },
} satisfies Prisma.PlanInclude;
type PlanRow = Prisma.PlanGetPayload<{ include: typeof planInclude }>;

// Highest position first (the reorder convention), the key for ties
const planOrder = [
  { position: 'desc' },
  { key: 'asc' },
] satisfies Prisma.PlanOrderByWithRelationInput[];

@Injectable()
export class PlanService {
  private readonly logger = new Logger(PlanService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: StripeCatalogService,
  ) {}

  /** The signup page: plans new shops can choose, with their current prices */
  async listOffered(): Promise<OfferedPlan[]> {
    const plans = await this.prisma.plan.findMany({
      where: { offered: true },
      include: planInclude,
      orderBy: planOrder,
    });
    return plans.map(toOfferedPlan);
  }

  /**
   * The plans a shop can pay for (Settings → Billing): the offered ones and any plan it has
   * its own prices on (B6b, also an unoffered one), each with its own amounts in place of
   * the plan's
   */
  async listForShop(tenantId: string): Promise<OfferedPlan[]> {
    const own = await this.prisma.planPrice.findMany({
      where: { tenantId, current: true },
      select: { planKey: true, currency: true, interval: true, amount: true },
    });
    const plans = await this.prisma.plan.findMany({
      where: {
        OR: [
          { offered: true },
          { key: { in: [...new Set(own.map((p) => p.planKey))] } },
        ],
      },
      include: planInclude,
      orderBy: planOrder,
    });
    return plans.map((row) => {
      const plan = toOfferedPlan(row);
      const mine = own.filter((price) => price.planKey === plan.key);
      const prices = plan.prices.map(
        (price) =>
          mine.find(
            (o) =>
              o.currency === price.currency && o.interval === price.interval,
          ) ?? price,
      );
      const extra = mine.filter(
        (o) =>
          !prices.some(
            (p) => p.currency === o.currency && p.interval === o.interval,
          ),
      );
      return {
        ...plan,
        prices: [...prices, ...extra].map(({ currency, interval, amount }) => ({
          currency,
          interval,
          amount,
        })),
      };
    });
  }

  /** Whether the shop can pay for the plan: offered, or one it has its own prices on */
  async canPayFor(tenantId: string, planKey: string): Promise<boolean> {
    const count = await this.prisma.plan.count({
      where: {
        key: planKey,
        OR: [
          { offered: true },
          { prices: { some: { tenantId, current: true } } },
        ],
      },
    });
    return count > 0;
  }

  async list(): Promise<OwnerPlan[]> {
    const plans = await this.prisma.plan.findMany({
      include: planInclude,
      orderBy: planOrder,
    });
    return plans.map(toOwnerPlan);
  }

  async findOne(key: string): Promise<OwnerPlan> {
    const plan = await this.prisma.plan.findUnique({
      where: { key },
      include: planInclude,
    });
    if (!plan) throw new NotFoundException(`Plan '${key}' not found`);
    return toOwnerPlan(plan);
  }

  /** A new plan, last in the order (a key in use is a 409) */
  async create(dto: CreatePlanDto): Promise<OwnerPlan> {
    const { prices, ...plan } = dto;
    const lowest = await this.prisma.plan.aggregate({
      _min: { position: true },
    });
    await this.prisma.plan.create({
      data: {
        ...plan,
        position: (lowest._min.position ?? 1) - 1,
        prices: { create: prices.map((price) => ({ ...price })) },
      },
    });
    this.logger.log({ event: 'plan_created', plan: dto.key });
    return this.findOne(dto.key);
  }

  /**
   * Saves the plan; its features and messages reach every shop on it at once (its
   * Tenant.features and chatMessages, in the same transaction), each by its state and
   * own deal (`grantsFor`): a trial keeps the trial's messages, a deal its own.
   */
  async update(key: string, dto: SavePlanDto): Promise<OwnerPlan> {
    const before = await this.findOne(key);
    const shops = await this.prisma.$transaction(async (tx) => {
      await tx.plan.update({ where: { key }, data: dto });
      const [holders, settings] = await Promise.all([
        tx.subscription.findMany({
          where: { planKey: key, state: { in: [...HOLDING_STATES] } },
          select: {
            tenantId: true,
            state: true,
            dealMessages: true,
            dealFeatures: true,
          },
        }),
        tx.billingSettings.findUniqueOrThrow({
          where: { id: 1 },
          select: { trialMessages: true },
        }),
      ]);
      // One shop at a time inside the transaction (every shop on the plan, never capped)
      for (const holder of holders) {
        await tx.tenant.update({
          where: { id: holder.tenantId },
          data: grantsFor(holder, dto, settings.trialMessages),
        });
      }
      return holders.length;
    });
    this.logger.log({ event: 'plan_updated', plan: key, shops });
    if (before.name !== dto.name) await this.catalog.renameProduct(key);
    return this.findOne(key);
  }

  /** Only a plan no shop has; one in use is no longer offered instead */
  async delete(key: string): Promise<{ success: true }> {
    const plan = await this.findOne(key);
    refuseDeleteInUse(plan.shops, 'plan', 'shop');
    await this.prisma.plan.delete({ where: { key } });
    this.logger.log({ event: 'plan_deleted', plan: key });
    return { success: true };
  }

  /** Each changed amount becomes the current price; the old row stays for those paying it */
  async setPrices(key: string, dto: SetPlanPricesDto): Promise<OwnerPlan> {
    const plan = await this.findOne(key);
    const changed = dto.prices.filter(
      (price) => currentAmount(plan, price) !== price.amount,
    );
    if (changed.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        for (const price of changed) {
          await tx.planPrice.updateMany({
            where: {
              planKey: key,
              currency: price.currency,
              interval: price.interval,
              current: true,
              tenantId: null,
            },
            data: { current: false },
          });
          await tx.planPrice.create({
            data: { planKey: key, ...price, current: true },
          });
        }
      });
      this.logger.log({
        event: 'plan_prices_changed',
        plan: key,
        prices: changed.map((p) => `${p.currency}/${p.interval}`).join(','),
      });
    }
    return this.findOne(key);
  }

  /** The plans in this order (every key must be a plan) */
  async reorder(dto: ReorderPlansDto): Promise<OwnerPlan[]> {
    const known = await this.prisma.plan.count({
      where: { key: { in: dto.keys } },
    });
    if (known !== dto.keys.length) {
      throw new NotFoundException('A plan in the list does not exist');
    }
    const total = dto.keys.length;
    await this.prisma.$transaction(
      dto.keys.map((key, index) =>
        this.prisma.plan.update({
          where: { key },
          data: { position: total - 1 - index },
        }),
      ),
    );
    return this.list();
  }
}

const currentAmount = (plan: OwnerPlan, price: PlanPriceInput) =>
  plan.prices.find(
    (current) =>
      current.currency === price.currency &&
      current.interval === price.interval,
  )?.amount;

function toOwnerPlan(plan: PlanRow): OwnerPlan {
  return {
    key: plan.key,
    name: plan.name,
    features: plan.features,
    monthlyMessages: plan.monthlyMessages,
    chatServices: plan.chatServices,
    offered: plan.offered,
    position: plan.position,
    prices: plan.prices,
    shops: plan._count.subscriptions,
  };
}

const toOfferedPlan = ({
  key,
  name,
  features,
  monthlyMessages,
  chatServices,
  prices,
}: PlanRow): OfferedPlan => ({
  key,
  name,
  features,
  monthlyMessages,
  chatServices,
  prices,
});
