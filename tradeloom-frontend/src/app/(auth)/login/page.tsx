'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { AuthCard } from '@/components/auth/AuthCard';
import { loginFormSchema, type LoginForm } from '@/components/auth/auth-forms';
import { ResendConfirmation } from '@/components/auth/ResendConfirmation';
import { apiErrorText, useAuthFormMessages } from '@/components/auth/use-auth-form-messages';
import { Button } from '@/components/ui/button';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';

export default function LoginPage() {
  const t = useTranslations('auth.login');
  const tc = useTranslations('common');
  const { login } = useAuth();
  const messages = useAuthFormMessages();
  const schema = useMemo(() => loginFormSchema(messages), [messages]);
  const form = useForm<LoginForm>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });
  const [error, setError] = useState('');
  // A shop that opens once its owner confirms the email: offer the link again
  const [confirmFirst, setConfirmFirst] = useState(false);

  const onSubmit = form.handleSubmit(async ({ email, password }) => {
    setError('');
    setConfirmFirst(false);
    try {
      // Back to where sign-in was asked for (e.g. connecting Claude), never another site
      await login(email, password, new URLSearchParams(window.location.search).get('next'));
    } catch (err) {
      setError(apiErrorText(err, tc('unexpectedError')));
      setConfirmFirst(err instanceof ApiError && err.code === 'confirmEmailFirst');
    }
  });

  return (
    <AuthCard
      title={t('title')}
      description={t.rich('orSignUp', {
        link: (chunks) => (
          <Link href="/signup" className="font-medium text-accent-foreground underline-offset-4 hover:underline">
            {chunks}
          </Link>
        ),
      })}
    >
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
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem label={tc('password')}>
                <Input type="password" autoComplete="current-password" {...field} />
              </FormItem>
            )}
          />
          <Link href="/forgot-password" className="-mt-1 self-end text-sm text-accent-foreground underline-offset-4 hover:underline">
            {t('forgotPassword')}
          </Link>
          <FormError>{error}</FormError>
          <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
            {t('signIn')}
          </Button>
        </form>
      </Form>
      {confirmFirst && <ResendConfirmation email={form.getValues('email')} />}
    </AuthCard>
  );
}
