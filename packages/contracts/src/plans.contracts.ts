import { z } from 'zod';
import {
  BillingCurrencyValues,
  BillingIntervalValues,
  BillingSettingsRecordSchema,
  PlanPriceRecordSchema,
  PlanRecordSchema,
  SubscriptionStateValues,
  TenantFeatureValues,
} from './records.generated';

// A shop's plan gives it a set of Tradeloom features and a monthly chat allowance
// (docs/design/chatbot.md § 1, billing.md § 2). Plans, prices and the billing settings are
// data, changed on the owner's Plans screen; billing-service writes the shop's features and
// allowance (Tenant.features, Tenant.chatMessages) from its plan. The gateway refuses a
// route of a feature the shop lacks (403), and the sidebar hides it.

export const TenantFeatureSchema = z.enum(TenantFeatureValues);
export type TenantFeature = z.infer<typeof TenantFeatureSchema>;

export const TENANT_FEATURE_LABELS: Record<TenantFeature, string> = {
  chat: 'Chat',
  catalog: 'Catalog (entities, pages, services)',
  store_sync: 'Store sync (integrations)',
  trade_in: 'Trade-in',
};

export const BillingCurrencySchema = z.enum(BillingCurrencyValues);
export type BillingCurrency = z.infer<typeof BillingCurrencySchema>;
export const BillingIntervalSchema = z.enum(BillingIntervalValues);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;
export const SubscriptionStateSchema = z.enum(SubscriptionStateValues);
export type SubscriptionState = z.infer<typeof SubscriptionStateSchema>;

export const SUBSCRIPTION_STATE_LABELS: Record<SubscriptionState, string> = {
  pending: 'Waiting for approval',
  trialing: 'Trial',
  active: 'Paying',
  past_due: 'Payment failed',
  ended: 'Ended',
  free: 'Free',
};

/** The plan the signup page starts on, and a signup without a plan gets */
export const DEFAULT_PLAN_KEY = 'tradeloom';

/** A plan's key: lower case, digits and _, never changed once made */
export const PlanKeySchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, 'Lower-case letters, digits and _ (2–40)');

const FeatureListSchema = z
  .array(TenantFeatureSchema)
  .max(TenantFeatureValues.length)
  .refine((features) => new Set(features).size === features.length, {
    message: 'Each feature once',
  });

/** Minor units (öre, cents), excl. VAT */
const AmountSchema = z.number().int().min(0).max(100_000_000);

/** A price as the screens send it: one per currency and interval */
export const PlanPriceInputSchema = z.strictObject({
  currency: BillingCurrencySchema,
  interval: BillingIntervalSchema,
  amount: AmountSchema,
});
export type PlanPriceInput = z.infer<typeof PlanPriceInputSchema>;

const PriceListSchema = z
  .array(PlanPriceInputSchema)
  .min(1)
  .max(BillingCurrencyValues.length * BillingIntervalValues.length)
  .refine(
    (prices) =>
      new Set(prices.map((price) => `${price.currency}|${price.interval}`))
        .size === prices.length,
    { message: 'One price per currency and interval' },
  );

/** PUT /owner/plans/:key: what changes for every shop on it at once (features, messages) and its name */
export const SavePlanSchema = z.strictObject({
  name: z.string().trim().min(1).max(60),
  features: FeatureListSchema,
  monthlyMessages: z.number().int().min(0).max(1_000_000),
  offered: z.boolean(),
});
export type SavePlanDto = z.infer<typeof SavePlanSchema>;

/** POST /owner/plans: a new plan with its prices */
export const CreatePlanSchema = SavePlanSchema.extend({
  key: PlanKeySchema,
  prices: PriceListSchema,
});
export type CreatePlanDto = z.infer<typeof CreatePlanSchema>;

/** PUT /owner/plans/:key/prices: new amounts become the current prices; the old rows stay */
export const SetPlanPricesSchema = z.strictObject({ prices: PriceListSchema });
export type SetPlanPricesDto = z.infer<typeof SetPlanPricesSchema>;

/** PUT /owner/plans/order: the plans' order on the signup page and the screens */
export const ReorderPlansSchema = z.strictObject({
  keys: z
    .array(PlanKeySchema)
    .min(1)
    .max(50)
    .refine((keys) => new Set(keys).size === keys.length, {
      message: 'Each plan once',
    }),
});
export type ReorderPlansDto = z.infer<typeof ReorderPlansSchema>;

/** PUT /owner/billing-settings */
export const SaveBillingSettingsSchema = z.strictObject({
  trialDays: z.number().int().min(0).max(90),
  trialMessages: z.number().int().min(0).max(100_000),
  graceDays: z.number().int().min(0).max(60),
  packMessages: z.number().int().min(1).max(100_000),
  packPriceSek: AmountSchema,
  packPriceEur: AmountSchema,
});
export type SaveBillingSettingsDto = z.infer<typeof SaveBillingSettingsSchema>;

/** PUT /owner/shops/:tenantId/plan */
export const SetShopPlanSchema = z.strictObject({ plan: PlanKeySchema });
export type SetShopPlanDto = z.infer<typeof SetShopPlanSchema>;

// Responses

export const PlanPriceSchema = PlanPriceRecordSchema.pick({
  currency: true,
  interval: true,
  amount: true,
});
export type PlanPrice = z.infer<typeof PlanPriceSchema>;

/** GET /plans (public, the signup page): the plans new shops can choose, with their current prices */
export const OfferedPlanSchema = PlanRecordSchema.pick({
  key: true,
  name: true,
  features: true,
  monthlyMessages: true,
}).extend({ prices: z.array(PlanPriceSchema) });
export type OfferedPlan = z.infer<typeof OfferedPlanSchema>;
export const OfferedPlanListSchema = z.array(OfferedPlanSchema);

/** GET /owner/plans: every plan with its current prices and how many shops have it */
export const OwnerPlanSchema = PlanRecordSchema.pick({
  key: true,
  name: true,
  features: true,
  monthlyMessages: true,
  offered: true,
  position: true,
}).extend({
  prices: z.array(PlanPriceSchema),
  shops: z.number().int(),
});
export type OwnerPlan = z.infer<typeof OwnerPlanSchema>;
export const OwnerPlanListSchema = z.array(OwnerPlanSchema);

export const BillingSettingsSchema = BillingSettingsRecordSchema.omit({
  id: true,
  updatedAt: true,
});
export type BillingSettings = z.infer<typeof BillingSettingsSchema>;

/** A shop's plan as the owner's screens show it */
export const ShopPlanSchema = z.object({
  key: z.string(),
  name: z.string(),
  state: SubscriptionStateSchema,
});
export type ShopPlan = z.infer<typeof ShopPlanSchema>;
