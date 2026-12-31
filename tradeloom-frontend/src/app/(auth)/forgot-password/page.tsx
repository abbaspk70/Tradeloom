'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { AuthCard, AuthFootnote, AuthNotice } from '@/components/auth/AuthCard';
import { emailFormSchema, type EmailForm } from '@/components/auth/auth-forms';
import { apiErrorText, useAuthFormMessages } from '@/components/auth/use-auth-form-messages';
import { Button } from '@/components/ui/button';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { authApi } from '@/lib/api';

const footLink = 'font-medium text-accent-foreground underline-offset-4 hover:underline';

export default function ForgotPasswordPage() {
  const t = useTranslations('auth.forgotPassword');
  const tc = useTranslations('common');
  const messages = useAuthFormMessages();
  const schema = useMemo(() => emailFormSchema(messages), [messages]);
  const form = useForm<EmailForm>({ resolver: zodResolver(schema), defaultValues: { email: '' } });
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setError('');
    try {
      await authApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(apiErrorText(err, tc('unexpectedError')));
    }
  });

  if (sent) {
    return (
      <AuthNotice
        tone="success"
        title={t('sentTitle')}
        actions={
          <Button asChild variant="outline">
            <Link href="/login">{t('backToSignIn')}</Link>
          </Button>
        }
      >
        <p>{t('sentText')}</p>
      </AuthNotice>
    );
  }

  return (
    <AuthCard title={t('title')} description={t('intro')}>
      <Form {...form}>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem label={tc('email')}>
                <Input type="email" autoComplete="email" {...field} />
              </FormItem>
            )}
          />
          <FormError>{error}</FormError>
          <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
            {t('send')}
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
