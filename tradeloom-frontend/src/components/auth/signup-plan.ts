import { DEFAULT_PLAN_KEY, TENANT_FEATURE_LABELS, type OfferedPlan, type TenantFeature } from '@tradeloom/contracts';

/** ?plan= of a link to the signup page; anything else is the default plan, or the first offered */
export function planFromParam(value: string | null, plans: readonly OfferedPlan[]): string {
  const asked = plans.find((plan) => plan.key === value);
  if (asked) return asked.key;
  return plans.find((plan) => plan.key === DEFAULT_PLAN_KEY)?.key ?? plans[0]?.key ?? DEFAULT_PLAN_KEY;
}

/** "Chat, Trade-in": what the plan gives, from its features (in the screen's language) */
export function planIncludes(
  plan: Pick<OfferedPlan, 'features'>,
  label: (feature: TenantFeature) => string = (feature) => TENANT_FEATURE_LABELS[feature],
): string {
  return plan.features.map(label).join(', ');
}
