import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import { MAX_PLAN_CHAT_SERVICES } from './chat.contracts';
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
  .regex(/^[a-z][a-z0-9_]{1,39}$/, CONTRACT_MESSAGES.planKey);

const FeatureListSchema = z
  .array(TenantFeatureSchema)
  .max(TenantFeatureValues.length)
  .refine((features) => new Set(features).size === features.length, {
    message: CONTRACT_MESSAGES.eachFeatureOnce,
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

const onePerCurrencyAndInterval = (prices: PlanPriceInput[]) =>
  new Set(prices.map((price) => `${price.currency}|${price.interval}`)).size ===
  prices.length;
const MAX_PRICES = BillingCurrencyValues.length * BillingIntervalValues.length;

const PriceListSchema = z
  .array(PlanPriceInputSchema)
  .min(1)
  .max(MAX_PRICES)
  .refine(onePerCurrencyAndInterval, {
    message: CONTRACT_MESSAGES.onePricePerCurrency,
  });

/** A shop's own prices: any of the plan's, or none */
const OwnPriceListSchema = z
  .array(PlanPriceInputSchema)
  .max(MAX_PRICES)
  .refine(onePerCurrencyAndInterval, {
    message: CONTRACT_MESSAGES.onePricePerCurrency,
  });

/** PUT /owner/plans/:key: what changes for every shop on it at once (features, messages) and its name */
export const SavePlanSchema = z.strictObject({
  name: z.string().trim().min(1).max(60),
  features: FeatureListSchema,
  monthlyMessages: z.number().int().min(0).max(1_000_000),
  /** The chat's own services a shop may keep (a shop without `catalog`) */
  chatServices: z.number().int().min(0).max(MAX_PLAN_CHAT_SERVICES),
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
      message: CONTRACT_MESSAGES.eachPlanOnce,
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
  /** Off: a signup opens once its owner confirms the email (only while payments are on) */
  approveSignupsByHand: z.boolean(),
  /** Days between the email about a new price and the move to it (the terms' notice period) */
  priceNoticeDays: z.number().int().min(1).max(365),
});
export type SaveBillingSettingsDto = z.infer<typeof SaveBillingSettingsSchema>;

/** A shop's own deal (billing.md § 5): its own monthly chat messages and features, and why */
export const ShopDealSchema = z.strictObject({
  /** null: the plan's monthly messages */
  messages: z.number().int().min(0).max(1_000_000).nullable(),
  /** Empty: the plan's features */
  features: z.array(TenantFeatureSchema).max(TenantFeatureValues.length),
  note: z.string().trim().max(500).nullable(),
  /** Its own prices on the plan (B6b), per currency and interval; missing ones are the plan's */
  prices: OwnPriceListSchema,
});
export type ShopDeal = z.infer<typeof ShopDealSchema>;

/** PUT /owner/shops/:tenantId/plan */
export const SetShopPlanSchema = z.strictObject({
  plan: PlanKeySchema,
  /** Make the shop free on the plan, given by Tradeloom (from a trial, ended, or not paying) */
  free: z.boolean().optional(),
  /** Its own deal; absent keeps it, null removes it */
  deal: ShopDealSchema.nullish(),
});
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
  chatServices: true,
}).extend({ prices: z.array(PlanPriceSchema) });
export type OfferedPlan = z.infer<typeof OfferedPlanSchema>;
export const OfferedPlanListSchema = z.array(OfferedPlanSchema);

/** GET /owner/plans: every plan with its current prices and how many shops have it */
export const OwnerPlanSchema = PlanRecordSchema.pick({
  key: true,
  name: true,
  features: true,
  monthlyMessages: true,
  chatServices: true,
  offered: true,
  position: true,
}).extend({
  prices: z.array(PlanPriceSchema),
  shops: z.number().int(),
});
export type OwnerPlan = z.infer<typeof OwnerPlanSchema>;
export const OwnerPlanListSchema = z.array(OwnerPlanSchema);

/**
 * Whether shops can pay: `off` until billing-service has Stripe keys (STRIPE_SECRET_KEY),
 * `test` with test-mode keys, `live` with live ones (docs/design/billing.md § 6)
 */
export const PaymentsModeSchema = z.enum(['off', 'test', 'live']);
export type PaymentsMode = z.infer<typeof PaymentsModeSchema>;

export const BillingSettingsSchema = BillingSettingsRecordSchema.omit({
  id: true,
  updatedAt: true,
  stripePortalConfigId: true,
}).extend({ payments: PaymentsModeSchema });
export type BillingSettings = z.infer<typeof BillingSettingsSchema>;

/** A shop's plan as the owner's screens show it */
export const ShopPlanSchema = z.object({
  key: z.string(),
  name: z.string(),
  state: SubscriptionStateSchema,
  deal: ShopDealSchema.nullable(),
});
export type ShopPlan = z.infer<typeof ShopPlanSchema>;

// A shop paying for its plan (docs/design/billing.md § 6, § 7): Settings → Billing, admins

/** POST /billing/checkout: Stripe Checkout for a plan (the shop's currency) */
export const StartCheckoutSchema = z.strictObject({
  plan: PlanKeySchema,
  interval: BillingIntervalSchema,
});
export type StartCheckoutDto = z.infer<typeof StartCheckoutSchema>;

/** PUT /billing/plan: another plan or interval for a paying shop, prorated by Stripe */
export const ChangePaidPlanSchema = z.strictObject({
  plan: PlanKeySchema,
  interval: BillingIntervalSchema,
});
export type ChangePaidPlanDto = z.infer<typeof ChangePaidPlanSchema>;

/** POST /billing/checkout, POST /billing/portal: where Stripe takes the admin */
export const BillingRedirectSchema = z.object({ url: z.string().url() });
export type BillingRedirect = z.infer<typeof BillingRedirectSchema>;

/** GET /billing: the shop's plan, what it pays and what its admin can do */
export const ShopBillingSchema = z.object({
  payments: PaymentsModeSchema,
  plan: z.object({ key: z.string(), name: z.string() }),
  state: SubscriptionStateSchema,
  /** What it pays (excl. VAT, minor units); null until it pays */
  price: PlanPriceSchema.nullable(),
  currentPeriodEnd: z.string().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  /** When its trial ends (a trial, or the end of one already past); null without a trial */
  trialEndsAt: z.string().nullable(),
  /** The currency its payments are in: the one it pays in, else from its business profile */
  currency: BillingCurrencySchema,
  /** Choose a plan (Checkout): payments on, not paying yet, not free or pending */
  canCheckout: z.boolean(),
  /** Change plan: paying through Stripe */
  canChangePlan: z.boolean(),
  /** Manage billing (Stripe's portal: card, invoices, cancel): has paid before */
  canManage: z.boolean(),
  /** The plans it can choose, with their current prices */
  plans: z.array(OfferedPlanSchema),
  /** One pack of extra chat messages in its currency (excl. VAT, minor units) */
  pack: z.object({ messages: z.number().int(), amount: z.number().int() }),
  /** Buy extra messages: payments on, the plan has chat, the shop has a plan running */
  canBuyPack: z.boolean(),
  /** Extra messages bought for this month (UTC), on top of the plan's */
  packMessagesThisMonth: z.number().int(),
});
export type ShopBilling = z.infer<typeof ShopBillingSchema>;
