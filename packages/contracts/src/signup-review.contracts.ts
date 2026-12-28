import { z } from 'zod';
import { PageQuerySchema, paginatedResponse } from './common.contracts';
import { TenantApprovalValues, TenantRecordSchema } from './records.generated';
import { TokenResponseSchema } from './auth.responses';
import { ShopPlanSchema } from './plans.contracts';

// Signups wait for Tradeloom's operator (docs/design/signup-approval.md): a new shop is
// pending until a super admin approves it on the Signups screen.

export const TenantApprovalSchema = z.enum(TenantApprovalValues);
export type TenantApproval = z.infer<typeof TenantApprovalSchema>;

export const TENANT_APPROVAL_LABELS: Record<TenantApproval, string> = {
  pending: 'Waiting',
  approved: 'Approved',
  rejected: 'Rejected',
};

/**
 * POST /auth/signup: a session only when the shop is approved at once (test stacks).
 * A waiting shop waits for the operator (`approval`; absent in older answers) or, when
 * signups are not approved by hand, for its owner to confirm the email (`email`).
 */
export const SignupWaitSchema = z.enum(['approval', 'email']);
export type SignupWait = z.infer<typeof SignupWaitSchema>;
export const SignupResultSchema = z.discriminatedUnion('status', [
  TokenResponseSchema.extend({ status: z.literal('approved') }),
  z.object({
    status: z.literal('pending'),
    waitsFor: SignupWaitSchema.optional(),
  }),
]);
export type SignupResult = z.infer<typeof SignupResultSchema>;

export const SignupReviewQuerySchema = PageQuerySchema.extend({
  approval: TenantApprovalSchema.default('pending'),
});
export type SignupReviewQuery = z.infer<typeof SignupReviewQuerySchema>;

/** One signup on the Signups screen: the shop and the person who signed up */
export const SignupReviewSchema = TenantRecordSchema.pick({
  id: true,
  name: true,
  slug: true,
  domain: true,
  approval: true,
  reviewedAt: true,
  features: true,
  createdAt: true,
}).extend({
  owner: z
    .object({
      firstName: z.string(),
      lastName: z.string(),
      email: z.string(),
      // Whether the owner opened the confirm link (docs/design/onboarding.md OB1)
      emailConfirmed: z.boolean(),
    })
    .nullable(),
  /** The plan asked for (billing-service's Subscription); null only before it is made */
  plan: ShopPlanSchema.nullable(),
});
export type SignupReview = z.infer<typeof SignupReviewSchema>;

export const SignupReviewPageSchema = paginatedResponse(SignupReviewSchema);
export type SignupReviewPage = z.infer<typeof SignupReviewPageSchema>;
