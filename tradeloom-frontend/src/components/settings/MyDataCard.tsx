'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, ApiError } from '@/lib/api';
import { Button, Card, CardHeader } from '@/components/ui';
import { myDataFileName } from './my-data';

/**
 * A person's own data (docs/design/personal-data.md → A person's own data): download what Tradeloom
 * keeps about you, and delete your own account. The owner's account goes with the shop.
 */
export function MyDataCard({ getToken }: { getToken: () => string | null }) {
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
      setError(err instanceof ApiError ? err.message : 'Could not download your data');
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
      setError(err instanceof ApiError ? err.message : 'Could not delete your account');
      setIsDeleting(false);
    }
  };

  const canDelete = user && !user.isOwner && user.role !== 'SUPER_ADMIN';

  return (
    <Card>
      <CardHeader title="Your data" description="What Tradeloom keeps about you, and deleting your account" />
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <div className="space-y-6 text-sm text-gray-700">
        <div>
          <p className="mb-2">
            Download your account details, your sign-in sessions and your API tokens and connected apps as a file. The
            shop&apos;s own records are not in it: they belong to the shop.
          </p>
          <Button variant="secondary" onClick={download} isLoading={isDownloading}>
            Download my data
          </Button>
        </div>

        <div className="border-t border-gray-200 pt-6">
          <h3 className="mb-2 font-medium text-gray-900">Delete my account</h3>
          {user?.isOwner ? (
            <p>
              You signed the shop up, so your account goes with the shop. To end it, end the plan in Settings → Billing;
              the shop and its data are then deleted after the period Tradeloom keeps ended shops.
            </p>
          ) : !canDelete ? (
            <p>The platform owner&apos;s account cannot be deleted here.</p>
          ) : !confirming ? (
            <>
              <p className="mb-2">
                You are signed out at once and can no longer sign in to this shop. Your sessions, API tokens and connected
                apps are deleted with the account. The shop keeps what you made in it.
              </p>
              <Button variant="danger" onClick={() => setConfirming(true)}>
                Delete my account
              </Button>
            </>
          ) : (
            <form onSubmit={deleteAccount} className="space-y-3">
              <p>Enter your password to delete your account. This cannot be undone.</p>
              <div>
                <label htmlFor="delete-account-password" className="mb-1 block font-medium text-gray-700">
                  Password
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
                  Delete my account for good
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setConfirming(false);
                    setPassword('');
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Card>
  );
}
