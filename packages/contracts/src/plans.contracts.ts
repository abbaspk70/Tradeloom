import { z } from 'zod';
import { TenantFeatureValues } from './records.generated';

// A shop's plan is the list of Tradeloom features it gives (docs/design/chatbot.md § 1).
// Only the features are stored; a plan is a named set of them. The gateway refuses a
// route of a feature the shop lacks (403), and the sidebar hides it.

export const TenantFeatureSchema = z.enum(TenantFeatureValues);
export type TenantFeature = z.infer<typeof TenantFeatureSchema>;

export const TENANT_FEATURE_LABELS: Record<TenantFeature, string> = {
  chat: 'Chat',
  catalog: 'Catalog (entities, pages, services)',
  store_sync: 'Store sync (integrations)',
  trade_in: 'Trade-in',
};

export const TENANT_PLANS = {
  chat: { label: 'Chat', features: ['chat'] },
  chat_pro: { label: 'Chat Pro', features: ['chat', 'catalog'] },
  tradeloom: { label: 'Tradeloom', features: [...TenantFeatureValues] },
} as const satisfies Record<
  string,
  { label: string; features: readonly TenantFeature[] }
>;
export type TenantPlan = keyof typeof TENANT_PLANS;
export const TenantPlanSchema = z.enum(
  Object.keys(TENANT_PLANS) as [TenantPlan, ...TenantPlan[]],
);

/** The plan whose features are exactly these, or null for a custom set */
export function planOf(features: readonly TenantFeature[]): TenantPlan | null {
  const given = new Set(features);
  for (const [plan, { features: planFeatures }] of Object.entries(
    TENANT_PLANS,
  )) {
    if (
      planFeatures.length === given.size &&
      planFeatures.every((feature) => given.has(feature))
    ) {
      return plan as TenantPlan;
    }
  }
  return null;
}

/** PUT /signups/:tenantId/features: the shop's whole new list (an empty list leaves only Settings) */
export const SetTenantFeaturesSchema = z.strictObject({
  features: z
    .array(TenantFeatureSchema)
    .max(TenantFeatureValues.length)
    .refine((features) => new Set(features).size === features.length, {
      message: 'Each feature once',
    }),
});
export type SetTenantFeaturesDto = z.infer<typeof SetTenantFeaturesSchema>;
