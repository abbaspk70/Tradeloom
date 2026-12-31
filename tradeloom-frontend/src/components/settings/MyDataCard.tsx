'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, ApiError } from '@/lib/api';
import { Button, Card, CardHeader } from '@/components/legacy';
import { myDataFileName } from './my-data';

/**
 * A person's own data (docs/design/personal-data.md → A person's own data): download what Tradeloom
 * keeps about you, and delete your own account. The owner's account goes with the shop.
 */
export function MyDataCard({ getToken }: { getToken: () => string | null }) {
  const t = useTranslations('settings.myData');
  const tc = useTranslations('common');
  const { user, logout } = useAuth();
  const [isDownloading, setIsDownloading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    const token = getToken();
    if (!token) return;
    setIsDownloading(true);
    setError('');
    try {
      const data = await authApi.myData(token);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = myDataFileName(data.exportedAt);
      link.click();
      // Released after the browser has started the download (at once can cancel it)
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('downloadFailed'));
    } finally {
      setIsDownloading(false);
    }
  };

  const deleteAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = getToken();
    if (!token) return;
    setIsDeleting(true);
    setError('');
    try {
      await authApi.deleteMyAccount(token, password);
      logout();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('deleteFailed'));
      setIsDeleting(false);
    }
  };

  const canDelete = user && !user.isOwner && user.role !== 'SUPER_ADMIN';

  return (
    <Card>
      <CardHeader title={t('title')} description={t('description')} />
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <div className="space-y-6 text-sm text-gray-700">
        <div>
          <p className="mb-2">
            {t('downloadText')}
          </p>
          <Button variant="secondary" onClick={download} isLoading={isDownloading}>
            {t('download')}
          </Button>
        </div>

        <div className="border-t border-gray-200 pt-6">
          <h3 className="mb-2 font-medium text-gray-900">{t('deleteTitle')}</h3>
          {user?.isOwner ? (
            <p>
              {t('ownerText')}
            </p>
          ) : !canDelete ? (
            <p>{t('platformOwner')}</p>
          ) : !confirming ? (
            <>
              <p className="mb-2">
                {t('deleteText')}
              </p>
              <Button variant="danger" onClick={() => setConfirming(true)}>
                {t('deleteTitle')}
              </Button>
            </>
          ) : (
            <form onSubmit={deleteAccount} className="space-y-3">
              <p>{t('enterPassword')}</p>
              <div>
                <label htmlFor="delete-account-password" className="mb-1 block font-medium text-gray-700">
                  {tc('password')}
                </label>
                <input
                  id="delete-account-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="block w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" variant="danger" isLoading={isDeleting} disabled={!password}>
                  {t('deleteForGood')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setConfirming(false);
                    setPassword('');
                  }}
                >
                  {tc('cancel')}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Card>
  );
}
