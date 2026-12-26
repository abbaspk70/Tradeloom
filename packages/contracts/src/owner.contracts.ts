import { z } from 'zod';
import { PageQuerySchema, paginatedResponse } from './common.contracts';
import { TenantRecordSchema } from './records.generated';
import { TenantApprovalSchema } from './signup-review.contracts';
import { TenantPlanSchema } from './plans.contracts';

// Tradeloom's owner area (docs/design/billing.md § 1): what the operator (super admin)
// sees across every shop. Only the /owner/* routes read across shops.

/** GET /owner/shops: every shop, newest first; `search` in its name, address, domain or its people's emails */
export const OwnerShopsQuerySchema = PageQuerySchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  approval: TenantApprovalSchema.optional(),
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
  /** The plan its features make, null for a set of features no plan has */
  plan: TenantPlanSchema.nullable(),
  owner: z
    .object({ firstName: z.string(), lastName: z.string(), email: z.string() })
    .nullable(),
  /** Its people (active or not) */
  people: z.number().int(),
  /** The latest sign-in of any of its people */
  lastActiveAt: z.iso.datetime().nullable(),
  /** Messages the chat answered this month (UTC), Try it included, as its allowance counts them */
  chatMessages: z.number().int(),
  /** The monthly allowance of its plan; null without the chat */
  chatAllowance: z.number().int().nullable(),
});
export type OwnerShop = z.infer<typeof OwnerShopSchema>;

export const OwnerShopPageSchema = paginatedResponse(OwnerShopSchema);
export type OwnerShopPage = z.infer<typeof OwnerShopPageSchema>;
