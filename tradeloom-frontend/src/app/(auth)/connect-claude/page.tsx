'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { API_TOKEN_SCOPES, OAUTH_REFRESH_TOKEN_DAYS, scopesForPlan, toggleScope, type ApiTokenScope } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { Loader2 } from 'lucide-react';
import { AuthCard, AuthNotice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { oauthApi, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { OAuthClient } from '@/types';

/**
 * The hosted connector's consent page (docs/design/content-agent.md 4a). Claude's
 * sign-in sends the browser here; the signed-in person allows or denies, and the API
 * answers where to send the browser back (Claude's registered address, never another).
 */
export default function ConnectClaudePage() {
  return (
    <Suspense fallback={null}>
      <ConnectClaude />
    </Suspense>
  );
}

function ConnectClaude() {
  const t = useTranslations('connectClaude');
  const tc = useTranslations('common');
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading, getToken } = useAuth();
  const [request] = useState(() => ({
    clientId: searchParams.get('client_id') ?? '',
    redirectUri: searchParams.get('redirect_uri') ?? '',
    codeChallenge: searchParams.get('code_challenge') ?? '',
    state: searchParams.get('state'),
    resource: searchParams.get('resource'),
    requested: (searchParams.get('scope') ?? '').split(' ').filter(Boolean),
  }));
  const complete = !!(request.clientId && request.redirectUri && request.codeChallenge);
  const [client, setClient] = useState<OAuthClient | null>(null);
  const [error, setError] = useState(complete ? '' : t('incomplete'));
  // What Claude asked for (everything when it names nothing known), but prices and
  // trade-in prices only when the person ticks them: changing prices is a choice, not a default
  const [scopes, setScopes] = useState<ApiTokenScope[]>(() => {
    const asked = API_TOKEN_SCOPES.filter((scope) => request.requested.includes(scope));
    return (asked.length > 0 ? asked : [...API_TOKEN_SCOPES]).filter(
      (scope) => scope !== 'prices:draft' && scope !== 'tradein:draft',
    );
  });
  const [isSending, setIsSending] = useState(false);

  // Not signed in: to the login page, and back here afterwards
  useEffect(() => {
    if (!isLoading && !user && complete) {
      router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
  }, [isLoading, user, complete, router]);

  useEffect(() => {
    if (!complete) return;
    let cancelled = false;
    oauthApi
      .getClient(request.clientId)
      .then((data) => {
        if (!cancelled) setClient(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : t('unknownApp'));
      });
    return () => {
      cancelled = true;
    };
  }, [complete, request.clientId, t]);

  // Only the drafts the shop's plan has a use for (a chat-only shop is never asked about pages)
  const offered = scopesForPlan(user?.features ?? []);
  const granted = scopes.filter((scope) => offered.includes(scope));

  const answer = async (approved: boolean) => {
    const token = getToken();
    if (!token) return;
    setIsSending(true);
    setError('');
    try {
      const { redirectUrl } = await oauthApi.authorize(token, {
        clientId: request.clientId,
        redirectUri: request.redirectUri,
        codeChallenge: request.codeChallenge,
        state: request.state,
        resource: request.resource,
        scopes: granted.length > 0 ? granted : ['content:read'],
        approved,
      });
      window.location.assign(redirectUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('sendFailed'));
      setIsSending(false);
    }
  };

  const toggle = (scope: ApiTokenScope) => setScopes((current) => toggleScope(current, scope));

  if (error) {
    return (
      <AuthNotice tone="error" title={t('cannotConnect')}>
        <p>{error}</p>
      </AuthNotice>
    );
  }
  if (!client || !user) {
    return (
      <p role="status" className="flex items-center gap-2 self-center text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {tc('loading')}
      </p>
    );
  }
  return (
    <AuthCard title={t('title', { app: client.clientName })} description={t('asks', { app: client.clientName, email: user.email })}>
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">{t('title', { app: client.clientName })}</legend>
        {offered.map((scope) => (
          <div key={scope} className={cn('flex items-start gap-3', scope === 'prices:draft' && 'ml-7')}>
            <Checkbox
              id={`scope-${scope}`}
              className="mt-0.5"
              checked={granted.includes(scope)}
              disabled={scope === 'content:read'}
              onCheckedChange={() => toggle(scope)}
            />
            <Label htmlFor={`scope-${scope}`} className="font-normal leading-snug">
              {t(`scope.${scope}`)}
            </Label>
          </div>
        ))}
      </fieldset>
      <p className="text-xs text-muted-foreground">{t('rules', { days: OAUTH_REFRESH_TOKEN_DAYS })}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button className="sm:flex-1" size="lg" loading={isSending} onClick={() => void answer(true)}>
          {t('allow')}
        </Button>
        <Button className="sm:flex-1" size="lg" variant="outline" disabled={isSending} onClick={() => void answer(false)}>
          {t('deny')}
        </Button>
      </div>
    </AuthCard>
  );
}
