'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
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

type State = { kind: 'checking' } | { kind: 'done'; shopOpened: boolean } | { kind: 'failed'; message: string };

function VerifyEmail() {
  const searchParams = useSearchParams();
  // Read once: the address bar then drops the token, so it stays out of history and screenshots
  const [token] = useState(() => searchParams.get('token') ?? '');
  const [state, setState] = useState<State>(() =>
    token ? { kind: 'checking' } : { kind: 'failed', message: 'This link is incomplete. Open the link in the email again.' },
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
        setState({ kind: 'failed', message: err instanceof ApiError ? err.message : 'An unexpected error occurred' }),
      );
  }, [token]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6 text-center">
        {state.kind === 'checking' && <p className="text-gray-600">Confirming your email…</p>}
        {state.kind === 'done' && (
          <>
            <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded">
              <h1 className="text-lg font-medium">Your email is confirmed</h1>
              <p className="mt-2 text-sm">
                {state.shopOpened
                  ? 'Thank you. Your shop is open: sign in to start your free trial.'
                  : 'Thank you. If your shop is still waiting for approval, we email you as soon as it is approved.'}
              </p>
            </div>
            <Link href="/login" className="font-medium text-blue-600 hover:text-blue-500">
              Sign in
            </Link>
          </>
        )}
        {state.kind === 'failed' && (
          <>
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
              <h1 className="text-lg font-medium">The email could not be confirmed</h1>
              <p className="mt-2 text-sm">{state.message}</p>
            </div>
            <ResendConfirmation />
            <Link href="/login" className="block font-medium text-blue-600 hover:text-blue-500">
              Back to sign in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
