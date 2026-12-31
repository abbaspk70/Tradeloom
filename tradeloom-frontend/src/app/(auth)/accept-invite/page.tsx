'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { AuthCard, AuthNotice } from '@/components/auth/AuthCard';
import { newPasswordFormSchema, type NewPasswordForm } from '@/components/auth/auth-forms';
import { NewPasswordFields } from '@/components/auth/NewPasswordFields';
import { apiErrorText, useAuthFormMessages } from '@/components/auth/use-auth-form-messages';
import { Button } from '@/components/ui/button';
import { Form, FormError } from '@/components/ui/form';
import { useAuth } from '@/contexts/AuthContext';
import { teamApi } from '@/lib/api';
import type { InviteInfo } from '@/types';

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
  const messages = useAuthFormMessages();
  const schema = useMemo(() => newPasswordFormSchema(messages), [messages]);
  const form = useForm<NewPasswordForm>({ resolver: zodResolver(schema), defaultValues: { password: '', confirmPassword: '' } });
  const [error, setError] = useState('');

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
        if (!cancelled) setLinkError(apiErrorText(err, t('checkFailed')));
      });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError('');
    try {
      // Signs in and opens the dashboard
      await acceptInvite(token, password);
    } catch (err) {
      setError(apiErrorText(err, tc('unexpectedError')));
    }
  });

  if (linkError) {
    return (
      <AuthNotice
        tone="error"
        title={t('unusableTitle')}
        actions={
          <Button asChild variant="outline">
            <Link href="/login">{t('goToSignIn')}</Link>
          </Button>
        }
      >
        <p>
          {linkError} {t('askAgain')}
        </p>
      </AuthNotice>
    );
  }
  if (!info) {
    return (
      <p role="status" className="flex items-center gap-2 self-center text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {t('checking')}
      </p>
    );
  }

  return (
    <AuthCard title={t('title', { shop: info.shopName })} description={t('intro', { name: info.firstName, email: info.email })}>
      <Form {...form}>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <NewPasswordFields control={form.control} passwordLabel={tc('password')} confirmLabel={tc('passwordAgain')} />
          <FormError>{error}</FormError>
          <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
            {t('submit')}
          </Button>
        </form>
      </Form>
    </AuthCard>
  );
}
