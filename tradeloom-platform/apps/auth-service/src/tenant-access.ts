import type { Prisma, Tenant } from '@prisma/client';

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

export const SIGNUP_PENDING_MESSAGE =
  'Your account is waiting for approval. You get an email once it is approved.';

/** A waiting shop that opens once its owner confirms the email (signups not approved by hand) */
export const CONFIRM_EMAIL_FIRST_MESSAGE =
  'Confirm your email first: your shop opens with the link we emailed you.';

/** Why the shop's people may not sign in, or null when they may */
export function tenantAccessRefusal(
  tenant: Pick<Tenant, 'isActive' | 'approval'>,
): string | null {
  if (tenant.approval === 'pending') return SIGNUP_PENDING_MESSAGE;
  if (tenant.approval === 'rejected') return 'Your signup was not approved.';
  if (!tenant.isActive) return 'This shop is deactivated.';
  return null;
}
