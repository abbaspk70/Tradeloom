import { DEFAULT_CURRENCY, OfferedPlanListSchema, type OfferedPlan, type PlanPrice } from '@tradeloom/contracts';
import { API_URL } from './site';

/** The plans the website sells: the offered ones without the store connection (that one is sold by talking to us) */
export function websitePlans(plans: OfferedPlan[]): OfferedPlan[] {
  return plans.filter((plan) => !plan.features.includes('store_sync'));
}

/** The plan's price in kronor for the interval, or null when it has none */
export function sekPrice(plan: OfferedPlan, interval: PlanPrice['interval']): number | null {
  return plan.prices.find((price) => price.currency === DEFAULT_CURRENCY && price.interval === interval)?.amount ?? null;
}

/** Whole kronor as Swedes write them ("4 950 kr"); amounts are öre */
export function kronor(amount: number): string {
  return `${new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 0 }).format(Math.round(amount / 100))} kr`;
}

/** How many months a year the yearly price saves, when it is a whole number (10 × the month: 2) */
export function monthsFree(plan: OfferedPlan): number | null {
  const month = sekPrice(plan, 'month');
  const year = sekPrice(plan, 'year');
  if (!month || !year) return null;
  const months = 12 - year / month;
  return Number.isInteger(months) && months > 0 ? months : null;
}

/**
 * The offered plans, refreshed hourly so a price changed on the Plans screen reaches the site
 * on its own; null when the API cannot be reached (the page then links to signup for prices).
 */
export async function loadPlans(): Promise<OfferedPlan[] | null> {
  try {
    const response = await fetch(`${API_URL}/plans`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    return websitePlans(OfferedPlanListSchema.parse(await response.json()));
  } catch {
    return null;
  }
}
