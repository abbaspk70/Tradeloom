import type { Prisma } from '@prisma/client';
import type { ShopPlan } from '@tradeloom/contracts';

/** What the owner's screens show of a shop's subscription (Signups, Shops, Change plan) */
export const shopPlanSelect = {
  planKey: true,
  state: true,
  dealMessages: true,
  dealFeatures: true,
  dealNote: true,
  plan: { select: { name: true } },
  tenant: {
    select: {
      ownPlanPrices: {
        where: { current: true },
        select: { planKey: true, currency: true, interval: true, amount: true },
        orderBy: [{ currency: 'asc' }, { interval: 'asc' }],
      },
    },
  },
} satisfies Prisma.SubscriptionSelect;

type ShopPlanRow = Prisma.SubscriptionGetPayload<{
  select: typeof shopPlanSelect;
}>;

/** The shop's plan, state and its own deal (null without one); own prices are its plan's */
export function toShopPlan(row: ShopPlanRow): ShopPlan {
  const prices = row.tenant.ownPlanPrices
    .filter((price) => price.planKey === row.planKey)
    .map(({ currency, interval, amount }) => ({ currency, interval, amount }));
  const hasDeal =
    row.dealMessages !== null ||
    row.dealFeatures.length > 0 ||
    row.dealNote !== null ||
    prices.length > 0;
  return {
    key: row.planKey,
    name: row.plan.name,
    state: row.state,
    deal: hasDeal
      ? {
          messages: row.dealMessages,
          features: row.dealFeatures,
          note: row.dealNote,
          prices,
        }
      : null,
  };
}
