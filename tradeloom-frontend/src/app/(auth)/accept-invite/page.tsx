'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { PASSWORD_MIN_LENGTH } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { teamApi, ApiError } from '@/lib/api';
import type { InviteInfo } from '@/types';

const inputClass =
  'mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm';

/**
 * Where a team invitation's link leads (`/accept-invite?token=…`, docs/design/
 * team-members.md): the invited person chooses a password and is signed in.
 */
export default function AcceptInvitePage() {
  return (
    <Suspense fallback={null}>
      <AcceptInviteForm />
    </Suspense>
  );
}

function AcceptInviteForm() {
  const t = useTranslations('auth.acceptInvite');
  const tc = useTranslations('common');
  const searchParams = useSearchParams();
  const { acceptInvite } = useAuth();
  // Read once: the address bar then drops the token, so it stays out of history and screenshots
  const [token] = useState(() => searchParams.get('token') ?? '');
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [linkError, setLinkError] = useState(token ? '' : t('incompleteLink'));
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    window.history.replaceState(null, '', '/accept-invite');
    let cancelled = false;
    teamApi
      .lookup(token)
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLinkError(err instanceof ApiError ? err.message : t('checkFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError(tc('passwordsDiffer'));
      return;
    }
    setError('');
    setIsLoading(true);
    try {
      await acceptInvite(token, password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tc('unexpectedError'));
      setIsLoading(false);
    }
  };

  if (linkError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-8 text-center">
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
            <h1 className="text-lg font-medium">{t('unusableTitle')}</h1>
            <p className="mt-2 text-sm">{linkError} {t('askAgain')}</p>
          </div>
          <Link href="/login" className="text-blue-600 hover:text-blue-500">
            {t('goToSignIn')}
          </Link>
        </div>
      </div>
    );
  }

  if (!info) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-sm text-gray-500">{t('checking')}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <h1 className="mt-6 text-center text-3xl font-extrabold text-gray-900">{t('title', { shop: info.shopName })}</h1>
          <p className="mt-2 text-center text-sm text-gray-600">
            {t('intro', { name: info.firstName, email: info.email })} {tc('passwordMinLength', { count: PASSWORD_MIN_LENGTH })}
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">{error}</div>}

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700">
              {tc('password')}
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={PASSWORD_MIN_LENGTH}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="confirm" className="block text-sm font-medium text-gray-700">
              {tc('passwordAgain')}
            </label>
            <input
              id="confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={PASSWORD_MIN_LENGTH}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputClass}
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? t('joining') : t('submit')}
          </button>
        </form>
      </div>
    </div>
  );
}
