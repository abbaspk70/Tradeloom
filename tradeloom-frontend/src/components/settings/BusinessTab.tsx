'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { LOCALES, type Locale } from '@tradeloom/contracts';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { LoadFailed } from '@/components/ui/load-failed';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import type { BusinessProfile } from '@/types';
import { businessFormSchema, toBusinessForm, toBusinessRequest, type BusinessForm } from './business-form';
import { SaveBar } from './SaveBar';
import { useBusinessProfile, useSaveBusinessProfile } from './use-shop-settings';

// Each language in its own name, as language pickers show them
const LOCALE_NAMES: Record<Locale, string> = {
  'sv-SE': 'Svenska',
  'en-GB': 'English',
};

/**
 * Settings → Business: the shop's name and contacts, the language of the texts sent to its store
 * and the currency of every price. Admins change it; Staff read it.
 */
export function BusinessTab({ canEdit }: { canEdit: boolean }) {
  const t = useTranslations('settings.business');
  const profile = useBusinessProfile();

  if (profile.isError && profile.data === undefined) return <LoadFailed message={t('loadFailed')} onRetry={() => void profile.refetch()} />;
  if (profile.data === undefined) return <Skeleton className="h-[28rem] max-w-3xl" />;
  // A new form once the saved profile changes from outside the form (another tab, a reload)
  return <BusinessFormCard key={profile.data?.updatedAt ?? 'new'} profile={profile.data} canEdit={canEdit} />;
}

function BusinessFormCard({ profile, canEdit }: { profile: BusinessProfile | null; canEdit: boolean }) {
  const t = useTranslations('settings.business');
  const form = useForm<BusinessForm>({ resolver: zodResolver(businessFormSchema), defaultValues: toBusinessForm(profile) });
  const save = useSaveBusinessProfile();
  const [error, setError] = useState('');
  useLeaveGuard(form.formState.isDirty);

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      // The saved profile replaces the form (its key is the profile's updatedAt)
      await save.mutateAsync(toBusinessRequest(values));
      toast.success(t('saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    }
  });

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <fieldset disabled={!canEdit} className="flex flex-col gap-5">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem label={t('name')}>
                  <Input maxLength={200} autoComplete="organization" {...field} />
                </FormItem>
              )}
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem label={t('email')} optional>
                    <Input type="email" maxLength={200} autoComplete="email" {...field} />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem label={t('phone')} optional>
                    <Input type="tel" maxLength={50} autoComplete="tel" {...field} />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="website"
                render={({ field }) => (
                  <FormItem label={t('website')} optional>
                    <Input type="url" maxLength={500} placeholder="https://" autoComplete="url" {...field} />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="locale"
                render={({ field }) => (
                  <FormItem label={t('locale')}>
                    <Select value={field.value} onValueChange={field.onChange} disabled={!canEdit}>
                      <SelectTrigger onBlur={field.onBlur}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LOCALES.map((locale) => (
                          <SelectItem key={locale} value={locale} lang={locale}>
                            {LOCALE_NAMES[locale]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <FormItem label={t('currency')} description={t('currencyHint')}>
                    <Input maxLength={3} placeholder="SEK" autoCapitalize="characters" className="sm:w-32" {...field} />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="bookingUrl"
              render={({ field }) => (
                <FormItem
                  label={t('bookingUrl')}
                  optional
                  description={t.rich('bookingUrlHint', {
                    a: '{service_slug}',
                    b: '{service_name}',
                    c: '{entity_slug}',
                    d: '{entity_name}',
                    code: (chunks) => <code className="rounded bg-muted px-1 text-foreground">{chunks}</code>,
                  })}
                >
                  <Input maxLength={500} placeholder="https://" {...field} />
                </FormItem>
              )}
            />
          </fieldset>
          <FormError>{error}</FormError>
          <SaveBar unsaved={form.formState.isDirty} saving={save.isPending} readOnly={canEdit ? undefined : t('adminsOnly')} />
        </form>
      </Form>
    </Card>
  );
}
