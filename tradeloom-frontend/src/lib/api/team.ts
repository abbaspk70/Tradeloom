import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { InviteMemberData, TeamRole } from '@/types';

// The shop's people and invitations (docs/design/team-members.md); managing them is for admins
export const teamApi = {
  get: (token: string) => fetchParsed(Contracts.TeamSchema, '/team', { token }),

  invite: (token: string, data: InviteMemberData) =>
    fetchParsed(Contracts.TeamInviteSchema, '/team/invites', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  resend: (token: string, id: string) =>
    fetchParsed(Contracts.TeamInviteSchema, `/team/invites/${id}/resend`, { method: 'POST', token }),

  cancel: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/team/invites/${id}`, { method: 'DELETE', token }),

  changeRole: (token: string, userId: string, role: TeamRole) =>
    fetchParsed(Contracts.TeamMemberSchema, `/team/members/${userId}/role`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ role }),
    }),

  remove: (token: string, userId: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/team/members/${userId}`, { method: 'DELETE', token }),

  /** Public: whose invitation a link is (the accept page) */
  lookup: (inviteToken: string) =>
    fetchParsed(Contracts.InviteInfoSchema, '/team/invites/lookup', {
      method: 'POST',
      body: JSON.stringify({ token: inviteToken }),
      skipAuthRefresh: true,
    }),

  /** Public: creates the account; answers like a login */
  accept: (inviteToken: string, password: string) =>
    fetchParsed(Contracts.TokenResponseSchema, '/team/invites/accept', {
      method: 'POST',
      body: JSON.stringify({ token: inviteToken, password }),
      skipAuthRefresh: true,
    }),
};
