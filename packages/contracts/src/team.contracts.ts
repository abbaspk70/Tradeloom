import { z } from 'zod';
import { EmailSchema, PASSWORD_MIN_LENGTH } from './auth.contracts';
import {
  TeamInviteRecordSchema,
  UserRecordSchema,
} from './records.generated';

// The shop's people: members and invitations (docs/design/team-members.md).

/** The roles a shop gives its people; super_admin is Tradeloom's operator, never given here. */
export const TEAM_ROLES = ['TENANT_ADMIN', 'USER'] as const;
export const TeamRoleSchema = z.enum(TEAM_ROLES);
export type TeamRole = z.infer<typeof TeamRoleSchema>;

export const TEAM_ROLE_LABELS: Record<TeamRole, string> = {
  TENANT_ADMIN: 'Admin',
  USER: 'Staff',
};

/** How long an invitation's link works */
export const TEAM_INVITE_DAYS = 7;

const NameSchema = z.string().trim().min(1).max(100);

export const InviteMemberSchema = z.strictObject({
  email: EmailSchema,
  firstName: NameSchema,
  lastName: NameSchema,
  role: TeamRoleSchema,
});
export type InviteMemberDto = z.infer<typeof InviteMemberSchema>;

export const ChangeMemberRoleSchema = z.strictObject({
  role: TeamRoleSchema,
});
export type ChangeMemberRoleDto = z.infer<typeof ChangeMemberRoleSchema>;

/** The invitation link's token, sent in a body so it stays out of access logs */
export const InviteTokenSchema = z.strictObject({
  token: z.string().min(1).max(200),
});
export type InviteTokenDto = z.infer<typeof InviteTokenSchema>;

export const AcceptInviteSchema = z.strictObject({
  token: z.string().min(1).max(200),
  password: z.string().min(PASSWORD_MIN_LENGTH),
});
export type AcceptInviteDto = z.infer<typeof AcceptInviteSchema>;

// Responses

export const TeamMemberSchema = UserRecordSchema.pick({
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  isOwner: true,
  lastLoginAt: true,
  createdAt: true,
});
export type TeamMember = z.infer<typeof TeamMemberSchema>;

export const TeamInviteSchema = TeamInviteRecordSchema.omit({
  tokenHash: true,
  tenantId: true,
}).extend({ role: TeamRoleSchema });
export type TeamInvite = z.infer<typeof TeamInviteSchema>;

export const TeamSchema = z.object({
  members: z.array(TeamMemberSchema),
  invites: z.array(TeamInviteSchema),
});
export type Team = z.infer<typeof TeamSchema>;

/** What the accept page shows before the person chooses a password */
export const InviteInfoSchema = z.object({
  shopName: z.string(),
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
});
export type InviteInfo = z.infer<typeof InviteInfoSchema>;
