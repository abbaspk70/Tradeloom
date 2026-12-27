import { z } from 'zod';
import { PageQuerySchema, paginatedResponse } from './common.contracts';
import { PaymentKindValues, TenantRecordSchema } from './records.generated';
import { TenantApprovalSchema } from './signup-review.contracts';
import {
  BillingCurrencySchema,
  PaymentsModeSchema,
  PlanPriceSchema,
  ShopPlanSchema,
  SubscriptionStateSchema,
} from './plans.contracts';

// Tradeloom's owner area (docs/design/billing.md § 1): what the operator (super admin)
// sees across every shop. Only the /owner/* routes read across shops.

/** GET /owner/shops: every shop, newest first; `search` in its name, address, domain or its people's emails; `state` its subscription's */
export const OwnerShopsQuerySchema = PageQuerySchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  approval: TenantApprovalSchema.optional(),
  state: SubscriptionStateSchema.optional(),
});
export type OwnerShopsQuery = z.infer<typeof OwnerShopsQuerySchema>;

/** One shop on the Shops screen */
export const OwnerShopSchema = TenantRecordSchema.pick({
  id: true,
  name: true,
  slug: true,
  domain: true,
  isActive: true,
  approval: true,
  features: true,
  createdAt: true,
}).extend({
  /** Its plan and subscription state; null only before billing-service made it */
  plan: ShopPlanSchema.nullable(),
  owner: z
    .object({ firstName: z.string(), lastName: z.string(), email: z.string() })
    .nullable(),
  /** Its people (active or not) */
  people: z.number().int(),
  /** The latest sign-in of any of its people */
  lastActiveAt: z.iso.datetime().nullable(),
  /** Messages the chat answered this month (UTC), Try it included, as its allowance counts them */
  chatMessages: z.number().int(),
  /** Its monthly allowance (Tenant.chatMessages); null without the chat */
  chatAllowance: z.number().int().nullable(),
});
export type OwnerShop = z.infer<typeof OwnerShopSchema>;

export const OwnerShopPageSchema = paginatedResponse(OwnerShopSchema);
export type OwnerShopPage = z.infer<typeof OwnerShopPageSchema>;

// The owner's Billing screen (docs/design/billing.md § 1, B6c): income from what Stripe
// reported paid, what paying shops bring each month, failed payments and cancellations

export const PaymentKindSchema = z.enum(PaymentKindValues);
export type PaymentKind = z.infer<typeof PaymentKindSchema>;

/** A shop on the Billing screen's lists: its name, plan and what it pays (null until it pays) */
const BillingShopSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  plan: z.string(),
  price: PlanPriceSchema.nullable(),
});

/** GET /owner/billing */
export const OwnerBillingSchema = z.object({
  payments: PaymentsModeSchema,
  /** Paid per month (UTC) and currency, the last 12 months, newest first; minor units, VAT included; `refunded` (VAT included) is taken off, `tax` is net of refunds */
  income: z.array(
    z.object({
      month: z.string(),
      currency: BillingCurrencySchema,
      plans: z.number().int(),
      packs: z.number().int(),
      refunded: z.number().int(),
      tax: z.number().int(),
      payments: z.number().int(),
    }),
  ),
  /** What subscriptions paying now (active, payment failed) bring a month, excl. VAT (a yearly price / 12) */
  recurring: z.array(
    z.object({
      currency: BillingCurrencySchema,
      monthly: z.number().int(),
      subscriptions: z.number().int(),
    }),
  ),
  /** Shops per subscription state */
  states: z.array(
    z.object({ state: SubscriptionStateSchema, shops: z.number().int() }),
  ),
  /** Payment failed: since when, and when the grace days end it */
  failing: z.array(
    BillingShopSchema.extend({
      since: z.iso.datetime().nullable(),
      graceEndsAt: z.iso.datetime().nullable(),
    }),
  ),
  /** Cancelled in Stripe's portal: running until the period's end */
  cancelling: z.array(
    BillingShopSchema.extend({ periodEnd: z.iso.datetime().nullable() }),
  ),
});
export type OwnerBilling = z.infer<typeof OwnerBillingSchema>;

/** GET /owner/billing/paying: shops with a Stripe subscription, by name; `search` in the name */
export const OwnerPayingQuerySchema = PageQuerySchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
});
export type OwnerPayingQuery = z.infer<typeof OwnerPayingQuerySchema>;

export const OwnerPayingShopSchema = BillingShopSchema.extend({
  state: SubscriptionStateSchema,
  /** Paying its own price (B6b), not the plan's */
  ownPrice: z.boolean(),
  currentPeriodEnd: z.iso.datetime().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  trialEndsAt: z.iso.datetime().nullable(),
});
export type OwnerPayingShop = z.infer<typeof OwnerPayingShopSchema>;

export const OwnerPayingPageSchema = paginatedResponse(OwnerPayingShopSchema);
export type OwnerPayingPage = z.infer<typeof OwnerPayingPageSchema>;

// A new price for those paying an earlier one (docs/design/billing.md § 2, B6d)

/** One shop paying an earlier price of the plan, and the price it moves to */
export const PriceMoveShopSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  from: PlanPriceSchema,
  /** Its current price in the same currency and interval (its own first); null when the plan has none */
  to: PlanPriceSchema.nullable(),
  /** `to` is the shop's own price (B6b) */
  ownPrice: z.boolean(),
  /** Told already: the day Stripe's subscription goes on `to`; null until the move is started */
  movesAt: z.iso.datetime().nullable(),
});
export type PriceMoveShop = z.infer<typeof PriceMoveShopSchema>;

/** GET /owner/plans/:key/price-moves */
export const PriceMovesSchema = z.object({
  /** Days between the email and the move */
  noticeDays: z.number().int(),
  shops: z.array(PriceMoveShopSchema),
});
export type PriceMoves = z.infer<typeof PriceMovesSchema>;

/** POST /owner/plans/:key/price-moves: the shops told now, and the day they move */
export const PriceMoveStartedSchema = z.object({
  started: z.number().int(),
  movesAt: z.iso.datetime(),
});
export type PriceMoveStarted = z.infer<typeof PriceMoveStartedSchema>;
