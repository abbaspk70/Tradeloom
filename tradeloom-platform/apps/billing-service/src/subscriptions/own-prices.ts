import type { Prisma } from '@prisma/client';
import type { PlanPriceInput } from '@app/shared';

// A shop's own prices (docs/design/billing.md § 5, B6b): PlanPrice rows with its tenantId,
// for its plan only. Like a plan's prices, an amount never changes: a new amount is a new
// current row and the old one stays for a subscription paying it.

const sameSlot = (a: PlanPriceInput, b: PlanPriceInput) =>
  a.currency === b.currency && a.interval === b.interval;

/**
 * Writes the shop's own prices on `planKey`: those of another plan stop (they were for the
 * plan it had); with `prices`, each changed amount becomes a new current row and each slot
 * left out stops (the plan's price applies). Without `prices`, its own on `planKey` stay.
 */
export async function writeOwnPrices(
  tx: Prisma.TransactionClient,
  tenantId: string,
  planKey: string,
  prices: PlanPriceInput[] | undefined,
): Promise<{ added: number; stopped: number }> {
  const otherPlans = await tx.planPrice.updateMany({
    where: { tenantId, current: true, planKey: { not: planKey } },
    data: { current: false },
  });
  if (prices === undefined) return { added: 0, stopped: otherPlans.count };
  const current = await tx.planPrice.findMany({
    where: { tenantId, planKey, current: true },
    select: { id: true, currency: true, interval: true, amount: true },
  });
  const stop = current.filter(
    (existing) =>
      !prices.some(
        (price) =>
          sameSlot(price, existing) && price.amount === existing.amount,
      ),
  );
  const add = prices.filter(
    (price) =>
      !current.some(
        (existing) =>
          sameSlot(price, existing) && price.amount === existing.amount,
      ),
  );
  if (stop.length > 0) {
    await tx.planPrice.updateMany({
      where: { id: { in: stop.map((price) => price.id) }, tenantId },
      data: { current: false },
    });
  }
  if (add.length > 0) {
    await tx.planPrice.createMany({
      data: add.map((price) => ({
        ...price,
        planKey,
        tenantId,
        current: true,
      })),
    });
  }
  return { added: add.length, stopped: otherPlans.count + stop.length };
}
