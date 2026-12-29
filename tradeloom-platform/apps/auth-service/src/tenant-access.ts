import type { Prisma, Tenant } from '@prisma/client';
import type { ApiErrorCode } from '@app/shared';

// Whether the people of a shop may sign in and use their tokens: the shop is approved
// (docs/design/signup-approval.md) and not deactivated. Checked when a session starts
// (signIn) and on every request (validateToken, API tokens), so a change takes effect
// at once.

export const tenantAccessSelect = {
  isActive: true,
  approval: true,
  // What the plan gives, passed on to the gateway's feature check (docs/design/chatbot.md § 1)
  features: true,
} satisfies Prisma.TenantSelect;

/**
 * Why the shop's people may not sign in (an error code, API_ERRORS), or null when they may.
 * A waiting shop that opens once its owner confirms the email says `confirmEmailFirst` at
 * sign-in instead (AuthService.waitingRefusal)
 */
export function tenantAccessRefusal(
  tenant: Pick<Tenant, 'isActive' | 'approval'>,
): ApiErrorCode | null {
  if (tenant.approval === 'pending') return 'signupPending';
  if (tenant.approval === 'rejected') return 'signupRejected';
  if (!tenant.isActive) return 'shopDeactivated';
  return null;
}
