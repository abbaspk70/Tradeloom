'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { AuthCard, AuthFootnote, AuthNotice } from '@/components/auth/AuthCard';
import { newPasswordFormSchema, type NewPasswordForm } from '@/components/auth/auth-forms';
import { NewPasswordFields } from '@/components/auth/NewPasswordFields';
import { apiErrorText, useAuthFormMessages } from '@/components/auth/use-auth-form-messages';
import { Button } from '@/components/ui/button';
import { Form, FormError } from '@/components/ui/form';
import { ApiError, authApi } from '@/lib/api';

const footLink = 'font-medium text-accent-foreground underline-offset-4 hover:underline';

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
  const messages = useAuthFormMessages();
  const schema = useMemo(() => newPasswordFormSchema(messages), [messages]);
  const form = useForm<NewPasswordForm>({ resolver: zodResolver(schema), defaultValues: { password: '', confirmPassword: '' } });
  const [error, setError] = useState('');
  // The link is used up or expired: offer a new one beside the error
  const [linkFailed, setLinkFailed] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (token) window.history.replaceState(null, '', '/reset-password');
  }, [token]);

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError('');
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(apiErrorText(err, tc('unexpectedError')));
      setLinkFailed(err instanceof ApiError && err.status === 400);
    }
  });

  if (done) {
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
        <p>{t('doneText')}</p>
      </AuthNotice>
    );
  }
  if (!token) {
    return (
      <AuthNotice
        tone="error"
        title={t('incompleteTitle')}
        actions={
          <Button asChild variant="outline">
            <Link href="/forgot-password">{t('newLink')}</Link>
          </Button>
        }
      >
        <p>{t('incompleteText')}</p>
      </AuthNotice>
    );
  }

  return (
    <AuthCard title={t('title')}>
      <Form {...form}>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <NewPasswordFields control={form.control} passwordLabel={t('newPassword')} confirmLabel={t('newPasswordAgain')} />
          {error && (
            <FormError>
              {error}
              {linkFailed && (
                <>
                  {' '}
                  <Link href="/forgot-password" className="font-medium underline">
                    {t('newLink')}
                  </Link>
                </>
              )}
            </FormError>
          )}
          <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
            {t('submit')}
          </Button>
        </form>
      </Form>
      <AuthFootnote>
        <Link href="/login" className={footLink}>
          {t('backToSignIn')}
        </Link>
      </AuthFootnote>
    </AuthCard>
  );
}
