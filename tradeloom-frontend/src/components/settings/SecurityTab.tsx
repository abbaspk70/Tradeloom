'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { changePasswordFormSchema, type ChangePasswordForm } from '@/components/auth/auth-forms';
import { NewPasswordFields } from '@/components/auth/NewPasswordFields';
import { useAuthFormMessages } from '@/components/auth/use-auth-form-messages';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/lib/api';

const EMPTY: ChangePasswordForm = { currentPassword: '', password: '', confirmPassword: '' };

/** Settings → Security: a new password, with the current one; the rules are the sign-in pages' */
export function SecurityTab() {
  const t = useTranslations('settings.security');
  const { getToken } = useAuth();
  const messages = useAuthFormMessages();
  const schema = useMemo(() => changePasswordFormSchema(messages), [messages]);
  const form = useForm<ChangePasswordForm>({ resolver: zodResolver(schema), defaultValues: EMPTY });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = form.handleSubmit(async ({ currentPassword, password }) => {
    const token = getToken();
    if (!token) return;
    setError('');
    setSaving(true);
    try {
      await authApi.changePassword(token, currentPassword, password);
      form.reset(EMPTY);
      toast.success(t('changed'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'));
    } finally {
      setSaving(false);
    }
  });

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex max-w-md flex-col gap-5">
          <FormField
            control={form.control}
            name="currentPassword"
            render={({ field }) => (
              <FormItem label={t('current')}>
                <Input type="password" autoComplete="current-password" {...field} />
              </FormItem>
            )}
          />
          <NewPasswordFields control={form.control} passwordLabel={t('new')} confirmLabel={t('confirm')} />
          <FormError>{error}</FormError>
          <Button type="submit" className="w-fit" loading={saving}>
            {t('submit')}
          </Button>
        </form>
      </Form>
    </Card>
  );
}
