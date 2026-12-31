'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { TEAM_INVITE_DAYS, TEAM_ROLES, type TeamRole } from '@tradeloom/contracts';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { teamApi } from '@/lib/api';
import type { Team, TeamInvite, TeamMember } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/legacy';

const inputClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm';

/**
 * The shop's people (docs/design/team-members.md): members with their role, open
 * invitations, Invite. Admins only. The owner is always an admin and cannot be removed.
 */
export function TeamTab({ getToken, currentUserId }: { getToken: () => string | null; currentUserId: string }) {
  const t = useTranslations('settings.team');
  const tc = useTranslations('common');
  const tr = useTranslations('roles');
  const locale = useLocaleTag();
  const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale) : '—');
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
        if (!cancelled) setError(err instanceof Error ? err.message : t('loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(reload);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, reload, t]);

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
      t('roleChanged', { name: member.firstName, role: tr(role) }),
      t('roleFailed'),
    );

  const remove = (member: TeamMember) => {
    const name = `${member.firstName} ${member.lastName}`;
    if (!window.confirm(t('confirmRemove', { name }))) return;
    return act((token) => teamApi.remove(token, member.id), t('removed', { name }), t('removeFailed'));
  };

  const resend = (invite: TeamInvite) =>
    act(
      (token) => teamApi.resend(token, invite.id),
      t('resent', { email: invite.email }),
      t('inviteFailed'),
    );

  const cancel = (invite: TeamInvite) => {
    if (!window.confirm(t('confirmCancel', { email: invite.email }))) return;
    return act((token) => teamApi.cancel(token, invite.id), t('cancelled'), t('cancelFailed'));
  };

  return (
    <Card>
      <CardHeader
        title={t('title')}
        description={t('description')}
        actions={<Button onClick={() => setIsInviteOpen(true)}>{t('invite')}</Button>}
      />

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}
      {notice && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-green-50 text-green-700 border border-green-200">
          {notice}
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-gray-500">{tc('loading')}</p>
      ) : (
        <div className="space-y-8">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-4 font-medium">{t('name')}</th>
                  <th className="py-2 pr-4 font-medium">{tc('email')}</th>
                  <th className="py-2 pr-4 font-medium">{t('role')}</th>
                  <th className="py-2 pr-4 font-medium">{t('lastSignIn')}</th>
                  <th className="py-2"><span className="sr-only">{t('actions')}</span></th>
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
                        {isYou && <span className="ml-2 text-xs text-gray-500">{t('you')}</span>}
                      </td>
                      <td className="py-2 pr-4 text-gray-600">{member.email}</td>
                      <td className="py-2 pr-4">
                        {fixed ? (
                          <span className="text-gray-700">{member.isOwner ? t('owner') : tr('TENANT_ADMIN')}</span>
                        ) : (
                          <select
                            aria-label={t('roleOf', { name: member.firstName })}
                            value={member.role}
                            onChange={(e) => void changeRole(member, e.target.value as TeamRole)}
                            className="rounded-md border border-gray-300 px-2 py-1 text-sm"
                          >
                            {TEAM_ROLES.map((role) => (
                              <option key={role} value={role}>
                                {tr(role)}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-2 pr-4 text-gray-600">{formatDate(member.lastLoginAt)}</td>
                      <td className="py-2 text-right">
                        {!fixed && !isYou && (
                          <Button variant="ghost" size="sm" onClick={() => void remove(member)}>
                            {t('remove')}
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
              <h3 className="text-sm font-medium text-gray-900 mb-2">{t('invitations')}</h3>
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-200">
                    <th className="py-2 pr-4 font-medium">{t('name')}</th>
                    <th className="py-2 pr-4 font-medium">{tc('email')}</th>
                    <th className="py-2 pr-4 font-medium">{t('role')}</th>
                    <th className="py-2 pr-4 font-medium">{t('linkUntil')}</th>
                    <th className="py-2"><span className="sr-only">{t('actions')}</span></th>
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
                        <td className="py-2 pr-4 text-gray-600">{tr(invite.role)}</td>
                        <td className="py-2 pr-4">
                          {expired ? (
                            <span className="rounded px-2 py-0.5 text-xs bg-yellow-50 text-yellow-700">{t('expired')}</span>
                          ) : (
                            <span className="text-gray-600">{formatDate(invite.expiresAt)}</span>
                          )}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">
                          <Button variant="ghost" size="sm" onClick={() => void resend(invite)}>
                            {t('sendAgain')}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => void cancel(invite)}>
                            {t('cancelInvite')}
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
          setNotice(t('invited', { email, days: TEAM_INVITE_DAYS }));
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
  const t = useTranslations('settings.team');
  const tc = useTranslations('common');
  const tr = useTranslations('roles');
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
      setError(err instanceof Error ? err.message : t('inviteFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('inviteTitle')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="invite-first-name" className="block text-sm font-medium text-gray-700 mb-1">
              {t('firstName')}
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
              {t('lastName')}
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
            {tc('email')}
          </label>
          <input
            id="invite-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-gray-500">{t('inviteHint')}</p>
        </div>
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">{t('role')}</legend>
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
                  <span className="font-medium">{tr(value)}</span> — {t(`roleHelp.${value}`)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button type="submit" isLoading={isSaving}>
            {t('sendInvitation')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
