'use client';

import React, { useEffect, useState } from 'react';
import { API_TOKEN_MAX_DAYS, API_TOKEN_SCOPES, toggleScope, type ApiTokenScope } from '@tradeloom/contracts';
import { apiTokenApi } from '@/lib/api';
import type { ApiToken } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/ui';

const SCOPE_LABELS: Record<ApiTokenScope, string> = {
  'content:read': 'Read pages, entities and services',
  'pages:draft': 'Draft page changes (nothing changes until an admin approves them)',
  'entities:draft': 'Draft new entities',
  'services:draft': 'Draft service, service type and option changes, without prices',
  'prices:draft': 'Draft price and campaign changes too (needs services)',
  'tradein:draft': 'Draft trade-in prices and page texts',
};

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');

function tokenState(apiToken: ApiToken): { label: string; className: string } {
  if (apiToken.revokedAt) return { label: 'Revoked', className: 'bg-gray-100 text-gray-600' };
  if (new Date(apiToken.expiresAt) <= new Date()) return { label: 'Expired', className: 'bg-yellow-50 text-yellow-700' };
  return { label: 'Active', className: 'bg-green-50 text-green-700' };
}

/**
 * Personal access tokens: an API client (such as the content agent's connector) uses
 * one to act as the user who created it, limited to the token's scopes. The token is
 * shown once, when created. Admins see the tenant's tokens and create them; with
 * `mine` (Staff) the tab lists only the person's own tokens and Claude connections,
 * to revoke.
 */
export function ApiTokensTab({ getToken, mine = false }: { getToken: () => string | null; mine?: boolean }) {
  const [apiTokens, setApiTokens] = useState<ApiToken[]>([]);
  const [reload, setReload] = useState(0);
  const [loadedKey, setLoadedKey] = useState(-1);
  const [error, setError] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const isLoading = loadedKey !== reload;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    (mine ? apiTokenApi.getMine(token) : apiTokenApi.getAll(token))
      .then((data) => {
        if (cancelled) return;
        setApiTokens(data);
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The tokens could not be loaded');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(reload);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, reload, mine]);

  const revoke = async (apiToken: ApiToken) => {
    const token = getToken();
    if (!token) return;
    if (!window.confirm(`Revoke "${apiToken.name}"? Clients using it stop working at once.`)) return;
    try {
      await (mine ? apiTokenApi.revokeMine(token, apiToken.id) : apiTokenApi.revoke(token, apiToken.id));
      setReload((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The token could not be revoked');
    }
  };

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        {mine ? (
          <CardHeader
            title="Connected apps"
            description="Apps you connected to Tradeloom, such as Claude, act as you with the rights you approved. Revoke one to disconnect it at once."
          />
        ) : (
          <>
            <CardHeader
              title="API tokens"
              description="Tokens let an API client, such as the content agent, act as you with limited rights. Treat a token like a password."
            />
            <Button onClick={() => setIsCreateOpen(true)}>New token</Button>
          </>
        )}
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}

      {newToken && (
        <div className="mb-4 p-4 rounded-lg border border-green-200 bg-green-50 space-y-2">
          <p className="text-sm font-medium text-green-800">Copy the token now: it is not shown again.</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all rounded bg-white px-3 py-2 text-xs text-gray-900 border border-green-200">
              {newToken}
            </code>
            <Button variant="secondary" size="sm" onClick={() => void navigator.clipboard.writeText(newToken)}>
              Copy
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setNewToken(null)}>
            Done
          </Button>
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : apiTokens.length === 0 ? (
        <p className="text-sm text-gray-500">{mine ? 'No connected apps.' : 'No API tokens yet.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-200">
                <th className="py-2 pr-4 font-medium">Name</th>
                <th className="py-2 pr-4 font-medium">Token</th>
                <th className="py-2 pr-4 font-medium">Scopes</th>
                <th className="py-2 pr-4 font-medium">Expires</th>
                <th className="py-2 pr-4 font-medium">Last used</th>
                <th className="py-2 pr-4 font-medium">State</th>
                <th className="py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {apiTokens.map((apiToken) => {
                const state = tokenState(apiToken);
                return (
                  <tr key={apiToken.id} className="border-b border-gray-100">
                    <td className="py-2 pr-4 text-gray-900">{apiToken.name}</td>
                    <td className="py-2 pr-4 font-mono text-xs text-gray-600">{apiToken.prefix}…</td>
                    <td className="py-2 pr-4 text-gray-600">{apiToken.scopes.join(', ')}</td>
                    <td className="py-2 pr-4 text-gray-600">{formatDate(apiToken.expiresAt)}</td>
                    <td className="py-2 pr-4 text-gray-600">{formatDate(apiToken.lastUsedAt)}</td>
                    <td className="py-2 pr-4">
                      <span className={`rounded px-2 py-0.5 text-xs ${state.className}`}>{state.label}</span>
                    </td>
                    <td className="py-2 text-right">
                      {state.label === 'Active' && (
                        <Button variant="ghost" size="sm" onClick={() => void revoke(apiToken)}>
                          Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <CreateApiTokenModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        getToken={getToken}
        onCreated={(token) => {
          setIsCreateOpen(false);
          setNewToken(token);
          setReload((key) => key + 1);
        }}
      />
    </Card>
  );
}

function CreateApiTokenModal({
  isOpen,
  onClose,
  getToken,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  getToken: () => string | null;
  onCreated: (token: string) => void;
}) {
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<ApiTokenScope[]>(['content:read']);
  const [expiresInDays, setExpiresInDays] = useState(30);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const toggle = (scope: ApiTokenScope) => setScopes((current) => toggleScope(current, scope));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;
    setIsSaving(true);
    setError('');
    try {
      const created = await apiTokenApi.create(token, { name, scopes, expiresInDays });
      setName('');
      setScopes(['content:read']);
      setExpiresInDays(30);
      onCreated(created.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The token could not be created');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="New API token">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
        )}
        <div>
          <label htmlFor="api-tokens-tab-name" className="block text-sm font-medium text-gray-700 mb-1">Name</label>
          <input id="api-tokens-tab-name"
            type="text"
            required
            maxLength={100}
            value={name}
            placeholder="e.g. Content agent on my laptop"
            onChange={(e) => setName(e.target.value)}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
        </div>
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">Scopes</legend>
          <div className="space-y-2">
            {API_TOKEN_SCOPES.map((scope) => (
              <label key={scope} className="flex items-start gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={scopes.includes(scope)}
                  onChange={() => toggle(scope)}
                />
                <span>
                  <span className="font-mono text-xs">{scope}</span> — {SCOPE_LABELS[scope]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="api-tokens-tab-expires-after-days" className="block text-sm font-medium text-gray-700 mb-1">Expires after (days)</label>
          <input id="api-tokens-tab-expires-after-days"
            type="number"
            required
            min={1}
            max={API_TOKEN_MAX_DAYS}
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(Number(e.target.value))}
            className="block w-32 px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">At most {API_TOKEN_MAX_DAYS} days.</p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSaving} disabled={scopes.length === 0 || !name.trim()}>
            Create token
          </Button>
        </div>
      </form>
    </Modal>
  );
}
