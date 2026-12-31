'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { API_TOKEN_MAX_DAYS, scopesForPlan, toggleScope, type ApiTokenScope } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { apiTokenApi } from '@/lib/api';
import type { ApiToken } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/legacy';

// The label is the message settings.apiTokens.state.<key>; a scope's text is settings.apiTokens.scopes.<scope>
function tokenState(apiToken: ApiToken): { key: 'revoked' | 'expired' | 'active'; className: string } {
  if (apiToken.revokedAt) return { key: 'revoked', className: 'bg-gray-100 text-gray-600' };
  if (new Date(apiToken.expiresAt) <= new Date()) return { key: 'expired', className: 'bg-yellow-50 text-yellow-700' };
  return { key: 'active', className: 'bg-green-50 text-green-700' };
}

/**
 * Personal access tokens: an API client (such as the content agent's connector) uses
 * one to act as the user who created it, limited to the token's scopes. The token is
 * shown once, when created. Admins see the tenant's tokens and create them; with
 * `mine` (Staff) the tab lists only the person's own tokens and Claude connections,
 * to revoke.
 */
export function ApiTokensTab({ getToken, mine = false }: { getToken: () => string | null; mine?: boolean }) {
  const t = useTranslations('settings.apiTokens');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale) : '—');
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
        if (!cancelled) setError(err instanceof Error ? err.message : t('loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(reload);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, reload, mine, t]);

  const revoke = async (apiToken: ApiToken) => {
    const token = getToken();
    if (!token) return;
    if (!window.confirm(t('confirmRevoke', { name: apiToken.name }))) return;
    try {
      await (mine ? apiTokenApi.revokeMine(token, apiToken.id) : apiTokenApi.revoke(token, apiToken.id));
      setReload((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('revokeFailed'));
    }
  };

  return (
    <Card>
      {mine ? (
        <CardHeader title={t('appsTitle')} description={t('appsDescription')} />
      ) : (
        <CardHeader
          title={t('title')}
          description={t('description')}
          actions={<Button onClick={() => setIsCreateOpen(true)}>{t('new')}</Button>}
        />
      )}

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}

      {newToken && (
        <div className="mb-4 p-4 rounded-lg border border-green-200 bg-green-50 space-y-2">
          <p className="text-sm font-medium text-green-800">{t('copyNow')}</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all rounded bg-white px-3 py-2 text-xs text-gray-900 border border-green-200">
              {newToken}
            </code>
            <Button variant="secondary" size="sm" onClick={() => void navigator.clipboard.writeText(newToken)}>
              {t('copy')}
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setNewToken(null)}>
            {t('done')}
          </Button>
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-gray-500">{tc('loading')}</p>
      ) : apiTokens.length === 0 ? (
        <p className="text-sm text-gray-500">{mine ? t('noApps') : t('none')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-200">
                <th className="py-2 pr-4 font-medium">{t('name')}</th>
                <th className="py-2 pr-4 font-medium">{t('token')}</th>
                <th className="py-2 pr-4 font-medium">{t('scopesColumn')}</th>
                <th className="py-2 pr-4 font-medium">{t('expires')}</th>
                <th className="py-2 pr-4 font-medium">{t('lastUsed')}</th>
                <th className="py-2 pr-4 font-medium">{t('stateColumn')}</th>
                <th className="py-2"><span className="sr-only">{t('actions')}</span></th>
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
                      <span className={`rounded px-2 py-0.5 text-xs ${state.className}`}>{t(`state.${state.key}`)}</span>
                    </td>
                    <td className="py-2 text-right">
                      {state.key === 'active' && (
                        <Button variant="ghost" size="sm" onClick={() => void revoke(apiToken)}>
                          {t('revoke')}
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
  const { user } = useAuth();
  // Only the drafts the shop's plan has a use for
  const offered = scopesForPlan(user?.features ?? []);
  const t = useTranslations('settings.apiTokens');
  const tc = useTranslations('common');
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
      setError(err instanceof Error ? err.message : t('createFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('newTitle')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
        )}
        <div>
          <label htmlFor="api-tokens-tab-name" className="block text-sm font-medium text-gray-700 mb-1">{t('name')}</label>
          <input id="api-tokens-tab-name"
            type="text"
            required
            maxLength={100}
            value={name}
            placeholder={t('namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
        </div>
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1">{t('scopesColumn')}</legend>
          <div className="space-y-2">
            {offered.map((scope) => (
              <label key={scope} className="flex items-start gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={scopes.includes(scope)}
                  onChange={() => toggle(scope)}
                />
                <span>
                  <span className="font-mono text-xs">{scope}</span> — {t(`scopes.${scope}`)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="api-tokens-tab-expires-after-days" className="block text-sm font-medium text-gray-700 mb-1">{t('expiresAfter')}</label>
          <input id="api-tokens-tab-expires-after-days"
            type="number"
            required
            min={1}
            max={API_TOKEN_MAX_DAYS}
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(Number(e.target.value))}
            className="block w-32 px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">{t('atMostDays', { days: API_TOKEN_MAX_DAYS })}</p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button type="submit" isLoading={isSaving} disabled={scopes.length === 0 || !name.trim()}>
            {t('create')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
