'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { API_TOKEN_SCOPES, OAUTH_REFRESH_TOKEN_DAYS, scopesForPlan, toggleScope, type ApiTokenScope } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { oauthApi, ApiError } from '@/lib/api';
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

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6">
        {error ? (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
            <h1 className="text-lg font-medium">{t('cannotConnect')}</h1>
            <p className="mt-2 text-sm">{error}</p>
          </div>
        ) : !client || !user ? (
          <p className="text-center text-sm text-gray-500">{tc('loading')}</p>
        ) : (
          <div className="bg-white shadow rounded-lg p-6 space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-gray-900">{t('title', { app: client.clientName })}</h1>
              <p className="mt-2 text-sm text-gray-600">
                {t('asks', { app: client.clientName, email: user.email })}
              </p>
            </div>
            <div className="space-y-3">
              {offered.map((scope) => (
                <label
                  key={scope}
                  className={`flex items-start gap-3 text-sm text-gray-800 ${scope === 'prices:draft' ? 'ml-6' : ''}`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={granted.includes(scope)}
                    disabled={scope === 'content:read'}
                    onChange={() => toggle(scope)}
                  />
                  <span>{t(`scope.${scope}`)}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              {t('rules', { days: OAUTH_REFRESH_TOKEN_DAYS })}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isSending}
                onClick={() => void answer(true)}
                className="flex-1 py-2 px-4 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
              >
                {t('allow')}
              </button>
              <button
                type="button"
                disabled={isSending}
                onClick={() => void answer(false)}
                className="flex-1 py-2 px-4 rounded-md text-sm font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 disabled:opacity-50"
              >
                {t('deny')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
