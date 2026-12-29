'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { PASSWORD_MIN_LENGTH } from '@tradeloom/contracts';
import { authApi, ApiError } from '@/lib/api';

const inputClass =
  'mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm';

/**
 * Where the password reset email's link leads (`/reset-password?token=…`, docs/design/
 * emails.md, email 7): a new password for the account. The link works once, for an hour.
 */
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}

function ResetPasswordForm() {
  const t = useTranslations('auth.resetPassword');
  const tc = useTranslations('common');
  const searchParams = useSearchParams();
  // Read once: the address bar then drops the token, so it stays out of history and screenshots
  const [token] = useState(() => searchParams.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (token) window.history.replaceState(null, '', '/reset-password');
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError(tc('passwordsDiffer'));
      return;
    }
    setError('');
    setIsLoading(true);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tc('unexpectedError'));
    } finally {
      setIsLoading(false);
    }
  };

  if (!token || done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-8 text-center">
          {done ? (
            <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded">
              <h1 className="text-lg font-medium">{t('doneTitle')}</h1>
              <p className="mt-2 text-sm">{t('doneText')}</p>
            </div>
          ) : (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
              <h1 className="text-lg font-medium">{t('incompleteTitle')}</h1>
              <p className="mt-2 text-sm">{t('incompleteText')}</p>
            </div>
          )}
          <Link href={done ? '/login' : '/forgot-password'} className="text-blue-600 hover:text-blue-500">
            {done ? t('signIn') : t('newLink')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <h1 className="mt-6 text-center text-3xl font-extrabold text-gray-900">{t('title')}</h1>
          <p className="mt-2 text-center text-sm text-gray-600">{tc('passwordMinLength', { count: PASSWORD_MIN_LENGTH })}</p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
              {error}
              {/expired|used|invalid/i.test(error) && (
                <>
                  {' '}
                  <Link href="/forgot-password" className="underline">
                    {t('newLink')}
                  </Link>
                </>
              )}
            </div>
          )}

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700">
              {t('newPassword')}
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
              {t('newPasswordAgain')}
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
            {isLoading ? tc('saving') : t('submit')}
          </button>

          <div className="text-center">
            <Link href="/login" className="text-sm text-blue-600 hover:text-blue-500">
              {t('backToSignIn')}
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
