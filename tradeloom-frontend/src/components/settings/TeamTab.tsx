'use client';

import React, { useEffect, useState } from 'react';
import { TEAM_INVITE_DAYS, TEAM_ROLES, TEAM_ROLE_LABELS, type TeamRole } from '@tradeloom/contracts';
import { teamApi } from '@/lib/api';
import type { Team, TeamInvite, TeamMember } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/ui';

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');

const inputClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm';

const ROLE_HELP: Record<TeamRole, string> = {
  TENANT_ADMIN: 'Everything, including integrations, settings, the team and approving drafts',
  USER: 'Entities, pages, services, prices and trade-in; drafts with Claude; no integrations or settings',
};

/**
 * The shop's people (docs/design/team-members.md): members with their role, open
 * invitations, Invite. Admins only. The owner is always an admin and cannot be removed.
 */
export function TeamTab({ getToken, currentUserId }: { getToken: () => string | null; currentUserId: string }) {
  const [team, setTeam] = useState<Team>({ members: [], invites: [] });
  const [reload, setReload] = useState(0);
  const [loadedKey, setLoadedKey] = useState(-1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const isLoading = loadedKey !== reload;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    teamApi
      .get(token)
      .then((data) => {
        if (cancelled) return;
        setTeam(data);
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The team could not be loaded');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(reload);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, reload]);

  /** Runs an action, then reloads the list; errors are shown above it */
  const act = async (action: (token: string) => Promise<unknown>, done: string, failed: string) => {
    const token = getToken();
    if (!token) return;
    setError('');
    setNotice('');
    try {
      await action(token);
      setNotice(done);
      setReload((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : failed);
    }
  };

  const changeRole = (member: TeamMember, role: TeamRole) =>
    act(
      (token) => teamApi.changeRole(token, member.id, role),
      `${member.firstName} is now ${TEAM_ROLE_LABELS[role]}.`,
      'The role could not be changed',
    );

  const remove = (member: TeamMember) => {
    const name = `${member.firstName} ${member.lastName}`;
    if (!window.confirm(`Remove ${name}? They are signed out at once and their API tokens stop working.`)) return;
    return act((token) => teamApi.remove(token, member.id), `${name} was removed.`, 'The member could not be removed');
  };

  const resend = (invite: TeamInvite) =>
    act(
      (token) => teamApi.resend(token, invite.id),
      `The invitation was sent again to ${invite.email}.`,
      'The invitation could not be sent',
    );

  const cancel = (invite: TeamInvite) => {
    if (!window.confirm(`Cancel the invitation to ${invite.email}? Its link stops working.`)) return;
    return act((token) => teamApi.cancel(token, invite.id), 'The invitation was cancelled.', 'It could not be cancelled');
  };

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <CardHeader
          title="Team"
          description="The people who work with this shop in Tradeloom. Each signs in with their own email and password."
        />
        <Button onClick={() => setIsInviteOpen(true)}>Invite</Button>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}
      {notice && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-green-50 text-green-700 border border-green-200">
          {notice}
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : (
        <div className="space-y-8">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 pr-4 font-medium">Email</th>
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Last sign-in</th>
                  <th className="py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {team.members.map((member) => {
                  const fixed = member.isOwner || member.role === 'SUPER_ADMIN';
                  const isYou = member.id === currentUserId;
                  return (
                    <tr key={member.id} className="border-b border-gray-100">
                      <td className="py-2 pr-4 text-gray-900">
                        {member.firstName} {member.lastName}
                        {isYou && <span className="ml-2 text-xs text-gray-500">(you)</span>}
                      </td>
                      <td className="py-2 pr-4 text-gray-600">{member.email}</td>
                      <td className="py-2 pr-4">
                        {fixed ? (
                          <span className="text-gray-700">{member.isOwner ? 'Owner (Admin)' : 'Admin'}</span>
                        ) : (
                          <select
                            aria-label={`Role of ${member.firstName}`}
                            value={member.role}
                            onChange={(e) => void changeRole(member, e.target.value as TeamRole)}
                            className="rounded-md border border-gray-300 px-2 py-1 text-sm"
                          >
                            {TEAM_ROLES.map((role) => (
                              <option key={role} value={role}>
                                {TEAM_ROLE_LABELS[role]}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-2 pr-4 text-gray-600">{formatDate(member.lastLoginAt)}</td>
                      <td className="py-2 text-right">
                        {!fixed && !isYou && (
                          <Button variant="ghost" size="sm" onClick={() => void remove(member)}>
                            Remove
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {team.invites.length > 0 && (
            <div>
              <h3 className="text-sm font-medium text-gray-900 mb-2">Invitations</h3>
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-200">
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Email</th>
                    <th className="py-2 pr-4 font-medium">Role</th>
                    <th className="py-2 pr-4 font-medium">Link works until</th>
                    <th className="py-2"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {team.invites.map((invite) => {
                    const expired = new Date(invite.expiresAt) <= new Date();
                    return (
                      <tr key={invite.id} className="border-b border-gray-100">
                        <td className="py-2 pr-4 text-gray-900">
                          {invite.firstName} {invite.lastName}
                        </td>
                        <td className="py-2 pr-4 text-gray-600">{invite.email}</td>
                        <td className="py-2 pr-4 text-gray-600">{TEAM_ROLE_LABELS[invite.role]}</td>
                        <td className="py-2 pr-4">
                          {expired ? (
                            <span className="rounded px-2 py-0.5 text-xs bg-yellow-50 text-yellow-700">Expired</span>
                          ) : (
                            <span className="text-gray-600">{formatDate(invite.expiresAt)}</span>
                          )}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">
                          <Button variant="ghost" size="sm" onClick={() => void resend(invite)}>
                            Send again
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => void cancel(invite)}>
                            Cancel
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <InviteModal
        isOpen={isInviteOpen}
        onClose={() => setIsInviteOpen(false)}
        getToken={getToken}
        onInvited={(email) => {
          setIsInviteOpen(false);
          setError('');
          setNotice(`Invitation sent to ${email}. The link works for ${TEAM_INVITE_DAYS} days.`);
          setReload((key) => key + 1);
        }}
      />
    </Card>
  );
}

function InviteModal({
  isOpen,
  onClose,
  getToken,
  onInvited,
}: {
  isOpen: boolean;
  onClose: () => void;
  getToken: () => string | null;
  onInvited: (email: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [role, setRole] = useState<TeamRole>('USER');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;
    setIsSaving(true);
    setError('');
    try {
      await teamApi.invite(token, { email, firstName, lastName, role });
      setEmail('');
      setFirstName('');
      setLastName('');
      setRole('USER');
      onInvited(email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The invitation could not be sent');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Invite a team member">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="invite-first-name" className="block text-sm font-medium text-gray-700 mb-1">
              First name
            </label>
            <input
              id="invite-first-name"
              required
              maxLength={100}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="invite-last-name" className="block text-sm font-medium text-gray-700 mb-1">
              Last name
            </label>
            <input
              id="invite-last-name"
              required
              maxLength={100}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
        <div>
          <label htmlFor="invite-email" className="block text-sm font-medium text-gray-700 mb-1">
            Email
          </label>
          <input
            id="invite-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-gray-500">They get an email with a link to choose their password.</p>
        </div>
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">Role</legend>
          <div className="space-y-2">
            {TEAM_ROLES.map((value) => (
              <label key={value} className="flex items-start gap-2 text-sm text-gray-700">
                <input
                  type="radio"
                  name="invite-role"
                  className="mt-0.5"
                  checked={role === value}
                  onChange={() => setRole(value)}
                />
                <span>
                  <span className="font-medium">{TEAM_ROLE_LABELS[value]}</span> — {ROLE_HELP[value]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSaving}>
            Send invitation
          </Button>
        </div>
      </form>
    </Modal>
  );
}
