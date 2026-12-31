'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { API_TOKEN_MAX_DAYS, scopesForPlan, toggleScope } from '@tradeloom/contracts';
import { Copy, KeyRound, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmRemove } from '@/components/ui/confirm-remove';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadFailed } from '@/components/ui/load-failed';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/contexts/AuthContext';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import type { ApiToken } from '@/types';
import { NEW_TOKEN_FORM, tokenFormSchema, tokenState, toTokenRequest, type TokenForm, type TokenState } from './api-token-form';
import { useApiTokens, useCreateApiToken, useRevokeApiToken } from './use-settings-tools';

const STATE_TONES: Record<TokenState, BadgeTone> = { active: 'success', expired: 'attention', revoked: 'neutral' };

/**
 * Personal access tokens: an API client (such as the content agent's connector) uses one to act
 * as the person who created it, limited to the token's scopes; the token is shown once, when
 * created. Admins see the shop's tokens and create them; with `mine` (Staff) the tab lists only
 * the person's own tokens and Claude connections, to revoke.
 */
export function ApiTokensTab({ mine = false }: { mine?: boolean }) {
  const t = useTranslations('settings.apiTokens');
  const tokens = useApiTokens(mine);
  const [creating, setCreating] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{mine ? t('appsTitle') : t('title')}</CardTitle>
        {!mine && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            {t('new')}
          </Button>
        )}
        <CardDescription>{mine ? t('appsDescription') : t('description')}</CardDescription>
      </CardHeader>
      {tokens.isError && !tokens.data ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void tokens.refetch()} />
      ) : !tokens.data ? (
        <Skeleton className="h-32" aria-hidden="true" />
      ) : tokens.data.length === 0 ? (
        <EmptyState icon={KeyRound} title={mine ? t('noApps') : t('none')}>
          {mine ? t('noAppsText') : t('noneText')}
        </EmptyState>
      ) : (
        <TokenTable tokens={tokens.data} mine={mine} />
      )}
      {!mine && (
        <Dialog open={creating} onOpenChange={setCreating}>
          <DialogContent>{creating && <NewTokenDialog onDone={() => setCreating(false)} />}</DialogContent>
        </Dialog>
      )}
    </Card>
  );
}

function TokenTable({ tokens, mine }: { tokens: ApiToken[]; mine: boolean }) {
  const t = useTranslations('settings.apiTokens');
  const locale = useLocaleTag();
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('name')}</TableHead>
          <TableHead className="hidden md:table-cell">{t('scopesColumn')}</TableHead>
          <TableHead className="hidden sm:table-cell">{t('expires')}</TableHead>
          <TableHead className="hidden sm:table-cell">{t('lastUsed')}</TableHead>
          <TableHead>{t('stateColumn')}</TableHead>
          <TableHead className="hidden sm:table-cell">
            <span className="sr-only">{t('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tokens.map((apiToken) => {
          const state = tokenState(apiToken);
          const revoke = state === 'active' ? <RevokeToken apiToken={apiToken} mine={mine} /> : null;
          return (
            <TableRow key={apiToken.id}>
              <TableCell className="align-top">
                <p className="font-medium">{apiToken.name}</p>
                <p className="font-mono text-xs text-muted-foreground">{apiToken.prefix}…</p>
                <p className="text-xs text-muted-foreground sm:hidden">{t('expiresOn', { date: day(apiToken.expiresAt) })}</p>
                {revoke && <div className="mt-2 sm:hidden">{revoke}</div>}
              </TableCell>
              <TableCell className="hidden align-top md:table-cell">
                <ul className="flex flex-wrap gap-1">
                  {apiToken.scopes.map((scope) => (
                    <li key={scope}>
                      <Badge tone="neutral" className="font-mono">
                        {scope}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </TableCell>
              <TableCell className="hidden align-top whitespace-nowrap text-muted-foreground sm:table-cell">{day(apiToken.expiresAt)}</TableCell>
              <TableCell className="hidden align-top whitespace-nowrap text-muted-foreground sm:table-cell">
                {apiToken.lastUsedAt ? day(apiToken.lastUsedAt) : t('neverUsed')}
              </TableCell>
              <TableCell className="align-top">
                <Badge tone={STATE_TONES[state]}>{t(`state.${state}`)}</Badge>
              </TableCell>
              <TableCell className="hidden text-right align-top sm:table-cell">{revoke}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function RevokeToken({ apiToken, mine }: { apiToken: ApiToken; mine: boolean }) {
  const t = useTranslations('settings.apiTokens');
  const revoke = useRevokeApiToken(mine);
  return (
    <ConfirmRemove
      label={t('revoke')}
      ariaLabel={t('revokeNamed', { name: apiToken.name })}
      title={t('revokeTitle')}
      description={t('confirmRevoke', { name: apiToken.name })}
      onConfirm={() => revoke.mutateAsync(apiToken.id)}
      done={t('revoked', { name: apiToken.name })}
      failed={t('revokeFailed')}
    />
  );
}

/** New token: the form, then the token once with Copy */
function NewTokenDialog({ onDone }: { onDone: () => void }) {
  const [created, setCreated] = useState<string | null>(null);
  return created ? <CreatedToken token={created} onDone={onDone} /> : <NewTokenForm onCreated={setCreated} onCancel={onDone} />;
}

function NewTokenForm({ onCreated, onCancel }: { onCreated: (token: string) => void; onCancel: () => void }) {
  const t = useTranslations('settings.apiTokens');
  const tc = useTranslations('common');
  const { user } = useAuth();
  // Only the drafts the shop's plan has a use for
  const offered = scopesForPlan(user?.features ?? []);
  const form = useForm<TokenForm>({ resolver: zodResolver(tokenFormSchema), defaultValues: NEW_TOKEN_FORM });
  const create = useCreateApiToken();
  const [error, setError] = useState('');

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      const created = await create.mutateAsync(toTokenRequest(values));
      onCreated(created.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('createFailed'));
    }
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('newTitle')}</DialogTitle>
        <DialogDescription>{t('newDescription')}</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem label={t('name')}>
                <Input maxLength={100} autoComplete="off" placeholder={t('namePlaceholder')} {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="scopes"
            render={({ field, fieldState }) => (
              <fieldset className="grid gap-2" aria-describedby={fieldState.error ? 'token-scopes-error' : undefined}>
                <legend className="mb-1 font-sans text-sm font-medium">{t('scopesColumn')}</legend>
                {offered.map((scope) => {
                  const id = `token-scope-${scope.replace(':', '-')}`;
                  return (
                    <div key={scope} className="flex items-start gap-2">
                      <Checkbox
                        id={id}
                        className="mt-0.5"
                        checked={field.value.includes(scope)}
                        onCheckedChange={() => field.onChange(toggleScope(field.value, scope))}
                        onBlur={field.onBlur}
                      />
                      <Label htmlFor={id} className="grid gap-0.5 font-normal">
                        <span className="font-mono text-xs">{scope}</span>
                        <span className="text-muted-foreground">{t(`scopes.${scope}`)}</span>
                      </Label>
                    </div>
                  );
                })}
                {fieldState.error?.message && (
                  <p id="token-scopes-error" className="text-xs font-medium text-destructive">
                    {fieldState.error.message}
                  </p>
                )}
              </fieldset>
            )}
          />
          <FormField
            control={form.control}
            name="expiresInDays"
            render={({ field }) => (
              <FormItem label={t('expiresAfter')} description={t('atMostDays', { days: API_TOKEN_MAX_DAYS })}>
                <Input type="number" inputMode="numeric" min={1} max={API_TOKEN_MAX_DAYS} className="w-28" {...field} />
              </FormItem>
            )}
          />
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              {tc('cancel')}
            </Button>
            <Button type="submit" loading={create.isPending}>
              {t('create')}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}

function CreatedToken({ token, onDone }: { token: string; onDone: () => void }) {
  const t = useTranslations('settings.apiTokens');
  const copy = () =>
    navigator.clipboard.writeText(token).then(
      () => toast.success(t('copied')),
      () => toast.error(t('copyFailed')),
    );
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('createdTitle')}</DialogTitle>
        <DialogDescription>{t('copyNow')}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="created-api-token">{t('token')}</Label>
        <div className="flex gap-2">
          <Input id="created-api-token" readOnly value={token} className="font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
          <Button type="button" variant="outline" onClick={() => void copy()}>
            <Copy aria-hidden="true" />
            {t('copy')}
          </Button>
        </div>
      </div>
      <DialogFooter>
        <Button type="button" onClick={onDone}>
          {t('done')}
        </Button>
      </DialogFooter>
    </>
  );
}
