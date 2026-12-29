'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { authApi, ApiError } from '@/lib/api';
import { ResendConfirmation } from '@/components/auth/ResendConfirmation';

/**
 * Where the confirm email's link leads (`/verify-email?token=…`, docs/design/onboarding.md
 * OB1): confirms the address at once. The link works once, for 7 days. When signups are not
 * approved by hand, the owner's confirmation opens the shop (`shopOpened`).
 */
export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmail />
    </Suspense>
  );
}

// A failure's message is the server's, or null for an incomplete link
type State = { kind: 'checking' } | { kind: 'done'; shopOpened: boolean } | { kind: 'failed'; message: string | null };

function VerifyEmail() {
  const t = useTranslations('auth.verifyEmail');
  const tc = useTranslations('common');
  const searchParams = useSearchParams();
  // Read once: the address bar then drops the token, so it stays out of history and screenshots
  const [token] = useState(() => searchParams.get('token') ?? '');
  const [state, setState] = useState<State>(() =>
    token ? { kind: 'checking' } : { kind: 'failed', message: null },
  );
  // React's development double effect must not use the link twice
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    window.history.replaceState(null, '', '/verify-email');
    authApi
      .verifyEmail(token)
      .then((result) => setState({ kind: 'done', shopOpened: result.shopOpened === true }))
      .catch((err: unknown) =>
        setState({ kind: 'failed', message: err instanceof ApiError ? err.message : tc('unexpectedError') }),
      );
    // The ref above keeps a second run from using the link again
  }, [token, tc]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6 text-center">
        {state.kind === 'checking' && <p className="text-gray-600">{t('checking')}</p>}
        {state.kind === 'done' && (
          <>
            <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded">
              <h1 className="text-lg font-medium">{t('doneTitle')}</h1>
              <p className="mt-2 text-sm">
                {state.shopOpened ? t('shopOpened') : t('waitingForApproval')}
              </p>
            </div>
            <Link href="/login" className="font-medium text-blue-600 hover:text-blue-500">
              {t('signIn')}
            </Link>
          </>
        )}
        {state.kind === 'failed' && (
          <>
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
              <h1 className="text-lg font-medium">{t('failedTitle')}</h1>
              <p className="mt-2 text-sm">{state.message ?? t('incompleteLink')}</p>
            </div>
            <ResendConfirmation />
            <Link href="/login" className="block font-medium text-blue-600 hover:text-blue-500">
              {t('backToSignIn')}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
