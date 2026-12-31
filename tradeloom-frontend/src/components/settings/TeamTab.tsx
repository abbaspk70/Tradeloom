'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { TEAM_INVITE_DAYS, TEAM_ROLES, type TeamRole } from '@tradeloom/contracts';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmRemove } from '@/components/ui/confirm-remove';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadFailed } from '@/components/ui/load-failed';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/contexts/AuthContext';
import type { TeamInvite, TeamMember } from '@/types';
import { EMPTY_INVITE, inviteExpired, inviteFormSchema, type InviteForm } from './team-form';
import { useCancelInvite, useChangeRole, useInviteMember, useRemoveMember, useResendInvite, useTeam } from './use-team';

/**
 * The shop's people (docs/design/team-members.md): members with their role, open invitations,
 * Invite. Admins only. The owner is always an admin and cannot be removed.
 */
export function TeamTab() {
  const t = useTranslations('settings.team');
  const team = useTeam();
  const [inviting, setInviting] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <Button size="sm" onClick={() => setInviting(true)}>
            <UserPlus aria-hidden="true" />
            {t('invite')}
          </Button>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        {team.isError && !team.data ? (
          <LoadFailed message={t('loadFailed')} onRetry={() => void team.refetch()} />
        ) : !team.data ? (
          <Skeleton className="h-32" aria-hidden="true" />
        ) : (
          <MemberTable members={team.data.members} />
        )}
      </Card>

      {team.data && team.data.invites.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('invitations')}</CardTitle>
            <CardDescription>{t('invitationsDescription', { days: TEAM_INVITE_DAYS })}</CardDescription>
          </CardHeader>
          <InviteTable invites={team.data.invites} />
        </Card>
      )}

      <Dialog open={inviting} onOpenChange={setInviting}>
        <DialogContent>{inviting && <InviteDialog onDone={() => setInviting(false)} />}</DialogContent>
      </Dialog>
    </div>
  );
}

function MemberTable({ members }: { members: TeamMember[] }) {
  const t = useTranslations('settings.team');
  const tc = useTranslations('common');
  const tr = useTranslations('roles');
  const locale = useLocaleTag();
  const currentUserId = useAuth().user?.id;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('name')}</TableHead>
          <TableHead className="hidden md:table-cell">{tc('email')}</TableHead>
          <TableHead>{t('role')}</TableHead>
          <TableHead className="hidden sm:table-cell">{t('lastSignIn')}</TableHead>
          <TableHead className="hidden sm:table-cell">
            <span className="sr-only">{t('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {members.map((member) => {
          const isYou = member.id === currentUserId;
          // The owner and the operator keep their role; nobody removes themselves here (Profile → Your data)
          const fixed = member.isOwner || member.role === 'SUPER_ADMIN';
          const remove = !fixed && !isYou ? <RemoveMember member={member} /> : null;
          return (
            <TableRow key={member.id}>
              <TableCell className="align-top">
                <p className="font-medium">
                  {member.firstName} {member.lastName}
                  {isYou && <span className="ml-2 text-xs font-normal text-muted-foreground">{t('you')}</span>}
                </p>
                <p className="text-xs break-all text-muted-foreground md:hidden">{member.email}</p>
                {remove && <div className="mt-2 sm:hidden">{remove}</div>}
              </TableCell>
              <TableCell className="hidden align-top text-muted-foreground md:table-cell">{member.email}</TableCell>
              <TableCell className="align-top">{fixed ? <Badge tone="neutral">{member.isOwner ? t('owner') : tr('TENANT_ADMIN')}</Badge> : <RoleSelect member={member} />}</TableCell>
              <TableCell className="hidden align-top whitespace-nowrap text-muted-foreground sm:table-cell">
                {member.lastLoginAt ? new Date(member.lastLoginAt).toLocaleDateString(locale) : t('never')}
              </TableCell>
              <TableCell className="hidden text-right align-top sm:table-cell">{remove}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function RoleSelect({ member }: { member: TeamMember }) {
  const t = useTranslations('settings.team');
  const tr = useTranslations('roles');
  const change = useChangeRole();
  return (
    <Select
      value={member.role}
      disabled={change.isPending}
      onValueChange={(role) =>
        change.mutate(
          { id: member.id, role: role as TeamRole },
          {
            onSuccess: () => toast.success(t('roleChanged', { name: member.firstName, role: tr(role as TeamRole) })),
            onError: (error) => toast.error(error instanceof Error ? error.message : t('roleFailed')),
          },
        )
      }
    >
      <SelectTrigger aria-label={t('roleOf', { name: `${member.firstName} ${member.lastName}` })} className="h-8 w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {TEAM_ROLES.map((role) => (
          <SelectItem key={role} value={role}>
            {tr(role)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function RemoveMember({ member }: { member: TeamMember }) {
  const t = useTranslations('settings.team');
  const remove = useRemoveMember();
  const name = `${member.firstName} ${member.lastName}`;
  return (
    <ConfirmRemove
      label={t('remove')}
      ariaLabel={t('removeNamed', { name })}
      title={t('removeTitle')}
      description={t('confirmRemove', { name })}
      onConfirm={() => remove.mutateAsync(member.id)}
      done={t('removed', { name })}
      failed={t('removeFailed')}
    />
  );
}

function InviteTable({ invites }: { invites: TeamInvite[] }) {
  const t = useTranslations('settings.team');
  const tc = useTranslations('common');
  const tr = useTranslations('roles');
  const locale = useLocaleTag();
  // The moment the list was shown: an invitation expiring while it is open shows as expired on the next read
  const [now] = useState(() => new Date());
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('name')}</TableHead>
          <TableHead className="hidden md:table-cell">{tc('email')}</TableHead>
          <TableHead className="hidden sm:table-cell">{t('role')}</TableHead>
          <TableHead>{t('linkUntil')}</TableHead>
          <TableHead className="hidden sm:table-cell">
            <span className="sr-only">{t('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invites.map((invite) => {
          const actions = <InviteActions invite={invite} />;
          return (
            <TableRow key={invite.id}>
              <TableCell className="align-top">
                <p className="font-medium">
                  {invite.firstName} {invite.lastName}
                </p>
                <p className="text-xs break-all text-muted-foreground md:hidden">{invite.email}</p>
                <p className="text-xs text-muted-foreground sm:hidden">{tr(invite.role)}</p>
                <div className="mt-2 sm:hidden">{actions}</div>
              </TableCell>
              <TableCell className="hidden align-top text-muted-foreground md:table-cell">{invite.email}</TableCell>
              <TableCell className="hidden align-top sm:table-cell">{tr(invite.role)}</TableCell>
              <TableCell className="align-top whitespace-nowrap">
                {inviteExpired(invite.expiresAt, now) ? (
                  <Badge tone="attention">{t('expired')}</Badge>
                ) : (
                  <span className="text-muted-foreground">{new Date(invite.expiresAt).toLocaleDateString(locale)}</span>
                )}
              </TableCell>
              <TableCell className="hidden text-right align-top sm:table-cell">{actions}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function InviteActions({ invite }: { invite: TeamInvite }) {
  const t = useTranslations('settings.team');
  const resend = useResendInvite();
  const cancel = useCancelInvite();
  return (
    <div className="flex gap-2 sm:justify-end">
      <Button
        size="sm"
        variant="outline"
        loading={resend.isPending}
        aria-label={t('sendAgainTo', { email: invite.email })}
        onClick={() =>
          resend.mutate(invite.id, {
            onSuccess: () => toast.success(t('resent', { email: invite.email })),
            onError: (error) => toast.error(error instanceof Error ? error.message : t('inviteFailed')),
          })
        }
      >
        {t('sendAgain')}
      </Button>
      <ConfirmRemove
        label={t('cancelInvite')}
        ariaLabel={t('cancelInviteTo', { email: invite.email })}
        title={t('cancelTitle')}
        description={t('confirmCancel', { email: invite.email })}
        onConfirm={() => cancel.mutateAsync(invite.id)}
        done={t('cancelled')}
        failed={t('cancelFailed')}
      />
    </div>
  );
}

function InviteDialog({ onDone }: { onDone: () => void }) {
  const t = useTranslations('settings.team');
  const tc = useTranslations('common');
  const tr = useTranslations('roles');
  const form = useForm<InviteForm>({ resolver: zodResolver(inviteFormSchema), defaultValues: EMPTY_INVITE });
  const invite = useInviteMember();
  const [error, setError] = useState('');

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      await invite.mutateAsync(values);
      toast.success(t('invited', { email: values.email.trim(), days: TEAM_INVITE_DAYS }));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('inviteFailed'));
    }
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('inviteTitle')}</DialogTitle>
        <DialogDescription>{t('inviteHint')}</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem label={t('firstName')}>
                  <Input maxLength={100} autoComplete="off" {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem label={t('lastName')}>
                  <Input maxLength={100} autoComplete="off" {...field} />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem label={tc('email')}>
                <Input type="email" autoComplete="off" {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="role"
            render={({ field }) => (
              <fieldset className="grid gap-2">
                <legend className="mb-1.5 text-sm font-medium">{t('role')}</legend>
                <RadioGroup value={field.value} onValueChange={field.onChange} className="grid gap-2">
                  {TEAM_ROLES.map((role) => (
                    <Label
                      key={role}
                      htmlFor={`invite-role-${role}`}
                      className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 font-normal has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent"
                    >
                      <RadioGroupItem value={role} id={`invite-role-${role}`} className="mt-0.5" />
                      <span className="grid gap-0.5">
                        <span className="font-medium">{tr(role)}</span>
                        <span className="text-xs text-muted-foreground">{t(`roleHelp.${role}`)}</span>
                      </span>
                    </Label>
                  ))}
                </RadioGroup>
              </fieldset>
            )}
          />
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onDone}>
              {tc('cancel')}
            </Button>
            <Button type="submit" loading={invite.isPending}>
              {t('sendInvitation')}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
