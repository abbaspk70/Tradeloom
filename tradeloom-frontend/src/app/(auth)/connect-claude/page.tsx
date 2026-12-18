'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { API_TOKEN_SCOPES, OAUTH_REFRESH_TOKEN_DAYS, toggleScope, type ApiTokenScope } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { oauthApi, ApiError } from '@/lib/api';
import type { OAuthClient } from '@/types';

const SCOPE_TEXT: Record<ApiTokenScope, string> = {
  'content:read': 'Read your pages, entities, services and the store’s product counts',
  'pages:draft': 'Draft page changes (new pages, texts, order, collection rules)',
  'entities:draft': 'Draft new entities (name, parent, type, image, attribute values)',
  'services:draft': 'Draft service changes (texts, availability, times, custom fields; service types and options)',
  'prices:draft': 'Draft price and campaign changes too',
  'tradein:draft': 'Draft trade-in prices (what you pay per device and size) and trade-in page texts',
};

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
  const [error, setError] = useState(complete ? '' : 'This sign-in link is incomplete. Start connecting from Claude again.');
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
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'The app asking to connect is unknown');
      });
    return () => {
      cancelled = true;
    };
  }, [complete, request.clientId]);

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
        scopes: scopes.length > 0 ? scopes : ['content:read'],
        approved,
      });
      window.location.assign(redirectUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The answer could not be sent');
      setIsSending(false);
    }
  };

  const toggle = (scope: ApiTokenScope) => setScopes((current) => toggleScope(current, scope));

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6">
        {error ? (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
            <h2 className="text-lg font-medium">Claude cannot be connected</h2>
            <p className="mt-2 text-sm">{error}</p>
          </div>
        ) : !client || !user ? (
          <p className="text-center text-sm text-gray-500">Loading…</p>
        ) : (
          <div className="bg-white shadow rounded-lg p-6 space-y-5">
            <div>
              <h2 className="text-2xl font-extrabold text-gray-900">Connect {client.clientName}</h2>
              <p className="mt-2 text-sm text-gray-600">
                {client.clientName} asks to work in Tradeloom as you ({user.email}). It may:
              </p>
            </div>
            <div className="space-y-3">
              {API_TOKEN_SCOPES.map((scope) => (
                <label
                  key={scope}
                  className={`flex items-start gap-3 text-sm text-gray-800 ${scope === 'prices:draft' ? 'ml-6' : ''}`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={scopes.includes(scope)}
                    disabled={scope === 'content:read'}
                    onChange={() => toggle(scope)}
                  />
                  <span>{SCOPE_TEXT[scope]}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              Drafts wait for an admin to approve them in Tradeloom → Drafts; nothing changes until then. It cannot
              approve drafts, delete, sync or change settings. The connection is listed under Settings → API
              tokens, where an admin can revoke it; unused for {OAUTH_REFRESH_TOKEN_DAYS} days, it ends by itself.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isSending}
                onClick={() => void answer(true)}
                className="flex-1 py-2 px-4 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
              >
                Allow
              </button>
              <button
                type="button"
                disabled={isSending}
                onClick={() => void answer(false)}
                className="flex-1 py-2 px-4 rounded-md text-sm font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 disabled:opacity-50"
              >
                Deny
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
