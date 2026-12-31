'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CONTENT_GUIDELINES_MAX_LENGTH } from '@tradeloom/contracts';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { LoadFailed } from '@/components/ui/load-failed';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import type { ContentGuidelines } from '@/types';
import { guidelinesFormSchema, toGuidelinesForm, toGuidelinesRequest, type GuidelinesForm } from './guidelines-form';
import { SaveBar } from './SaveBar';
import { useContentGuidelines, useSaveContentGuidelines } from './use-shop-settings';

/**
 * Settings → Content guidelines: the shop's rules for the content agent, read before every draft,
 * and the SEO lengths a draft is warned about. Admins change them; Staff read them.
 */
export function ContentGuidelinesTab({ canEdit }: { canEdit: boolean }) {
  const t = useTranslations('settings.guidelines');
  const guidelines = useContentGuidelines();
  if (guidelines.isError && !guidelines.data) return <LoadFailed message={t('loadFailed')} onRetry={() => void guidelines.refetch()} />;
  if (!guidelines.data) return <Skeleton className="h-[34rem] max-w-3xl" />;
  return <GuidelinesCard key={guidelines.data.updatedAt ?? 'defaults'} guidelines={guidelines.data} canEdit={canEdit} />;
}

function GuidelinesCard({ guidelines, canEdit }: { guidelines: ContentGuidelines; canEdit: boolean }) {
  const t = useTranslations('settings.guidelines');
  const locale = useLocaleTag();
  const form = useForm<GuidelinesForm>({ resolver: zodResolver(guidelinesFormSchema), defaultValues: toGuidelinesForm(guidelines) });
  const text = useWatch({ control: form.control, name: 'text' });
  const save = useSaveContentGuidelines();
  const [error, setError] = useState('');
  useLeaveGuard(form.formState.isDirty);

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      // The saved guidelines replace the form (its key is their updatedAt)
      await save.mutateAsync(toGuidelinesRequest(values));
      toast.success(t('saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    }
  });

  const used = t('characters', { used: text.length.toLocaleString(locale), max: CONTENT_GUIDELINES_MAX_LENGTH.toLocaleString(locale) });
  const savedAt = guidelines.updatedAt ? t('savedAt', { time: new Date(guidelines.updatedAt).toLocaleString(locale) }) : t('notSaved');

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
              name="text"
              render={({ field }) => (
                <FormItem label={t('guidelines')} description={`${used} · ${savedAt}`}>
                  <Textarea rows={16} maxLength={CONTENT_GUIDELINES_MAX_LENGTH} placeholder={t('placeholder')} className="font-mono text-sm" {...field} />
                </FormItem>
              )}
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="seoTitleMax"
                render={({ field }) => (
                  <FormItem label={t('seoTitleMax')}>
                    <Input type="number" inputMode="numeric" min={10} max={300} className="w-28" {...field} />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="seoDescriptionMax"
                render={({ field }) => (
                  <FormItem label={t('seoDescriptionMax')}>
                    <Input type="number" inputMode="numeric" min={10} max={1000} className="w-28" {...field} />
                  </FormItem>
                )}
              />
            </div>
          </fieldset>
          <FormError>{error}</FormError>
          <SaveBar unsaved={form.formState.isDirty} saving={save.isPending} label={t('save')} readOnly={canEdit ? undefined : t('adminsOnly')} />
        </form>
      </Form>
    </Card>
  );
}
