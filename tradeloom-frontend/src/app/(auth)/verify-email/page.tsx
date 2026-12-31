'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { AuthNotice } from '@/components/auth/AuthCard';
import { ResendConfirmation } from '@/components/auth/ResendConfirmation';
import { Button } from '@/components/ui/button';
import { authApi } from '@/lib/api';
import { apiErrorText } from '@/components/auth/use-auth-form-messages';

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
  const [state, setState] = useState<State>(() => (token ? { kind: 'checking' } : { kind: 'failed', message: null }));
  // React's development double effect must not use the link twice
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    window.history.replaceState(null, '', '/verify-email');
    authApi
      .verifyEmail(token)
      .then((result) => setState({ kind: 'done', shopOpened: result.shopOpened === true }))
      .catch((err: unknown) => setState({ kind: 'failed', message: apiErrorText(err, tc('unexpectedError')) }));
    // The ref above keeps a second run from using the link again
  }, [token, tc]);

  if (state.kind === 'checking') {
    return (
      <p role="status" className="flex items-center gap-2 self-center text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {t('checking')}
      </p>
    );
  }
  if (state.kind === 'done') {
    return (
      <AuthNotice
        tone="success"
        title={t('doneTitle')}
        actions={
          <Button asChild>
            <Link href="/login">{t('signIn')}</Link>
          </Button>
        }
      >
        <p>{state.shopOpened ? t('shopOpened') : t('waitingForApproval')}</p>
      </AuthNotice>
    );
  }
  return (
    <AuthNotice
      tone="error"
      title={t('failedTitle')}
      actions={
        <>
          <ResendConfirmation />
          <Button asChild variant="ghost">
            <Link href="/login">{t('backToSignIn')}</Link>
          </Button>
        </>
      }
    >
      <p>{state.message ?? t('incompleteLink')}</p>
    </AuthNotice>
  );
}
