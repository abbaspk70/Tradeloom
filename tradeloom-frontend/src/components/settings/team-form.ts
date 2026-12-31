import { InviteMemberSchema, TEAM_ROLES } from '@tradeloom/contracts';
import { z } from 'zod';
import { withContract } from '@/lib/form-contract';

/** An invitation as the form holds it (also the request: the contract trims) */
export const inviteFormSchema = withContract(
  z.object({ firstName: z.string(), lastName: z.string(), email: z.string(), role: z.enum(TEAM_ROLES) }),
  InviteMemberSchema,
  (form) => form,
);
export type InviteForm = z.infer<typeof inviteFormSchema>;

export const EMPTY_INVITE: InviteForm = { firstName: '', lastName: '', email: '', role: 'USER' };

/** Whether an invitation's link has stopped working */
export const inviteExpired = (expiresAt: string, now: Date) => new Date(expiresAt) <= now;
