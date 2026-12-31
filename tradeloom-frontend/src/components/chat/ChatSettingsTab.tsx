'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CHAT_CONVERSATION_DAYS } from '@tradeloom/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { useForm, useWatch, type Control } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { originsFromText } from '@/lib/chat-snippet';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import type { ChatSettings } from '@/types';
import { chatSettingsForm, chatSettingsSchema, storeFor, toChatSettingsRequest, type ChatSettingsForm } from './chat-settings-form';
import { monthLabel } from './chat-usage';
import { UsageMeter } from './UsageMeter';
import { useChatSettings, useChatUsage, useSaveChatSettings } from './use-chat';

// The contract's limits, shown as the fields' maxLength
const TONE_MAX = 300;
const LINK_MAX = 500;

/**
 * The chat's settings (docs/design/chatbot.md § 5): on or off, its language and tone, where the
 * widget may run, where contact forms go and how long conversations are kept, the links in its
 * answers and product questions; this month's usage on top. How it looks is the Look tab's.
 */
export function ChatSettingsTab() {
  const t = useTranslations('chat');
  const settings = useChatSettings();
  if (settings.isError && !settings.data) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
        {t('settings.loadFailed')}
        <Button size="sm" variant="outline" onClick={() => void settings.refetch()}>
          {t('tryAgain')}
        </Button>
      </div>
    );
  }
  if (!settings.data) {
    return (
      <div className="flex max-w-2xl flex-col gap-4" aria-hidden="true">
        <Skeleton className="h-20" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <MonthUsage />
      <SettingsForm settings={settings.data} />
    </div>
  );
}

function MonthUsage() {
  const t = useTranslations('chat');
  const locale = useLocaleTag();
  const usage = useChatUsage();
  if (!usage.data) return null;
  const { messages, allowance, month } = usage.data;
  return (
    <Card className="gap-2 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span>
          {t.rich('settings.answeredThisMonth', {
            answered: messages.toLocaleString(locale),
            allowance: allowance.toLocaleString(locale),
            strong: (chunks) => <strong>{chunks}</strong>,
          })}
        </span>
        <span className="text-muted-foreground">{monthLabel(month, locale)}</span>
      </div>
      <UsageMeter answered={messages} allowance={allowance} label={t('usage.progressLabel')} />
      <p className="text-xs text-muted-foreground">{t('settings.usedUpNote')}</p>
    </Card>
  );
}

function SettingsForm({ settings }: { settings: ChatSettings }) {
  const t = useTranslations('chat.settings');
  const hasTradeIn = (useAuth().user?.features ?? []).includes('trade_in');
  const form = useForm<ChatSettingsForm>({ resolver: zodResolver(chatSettingsSchema), defaultValues: chatSettingsForm(settings) });
  const save = useSaveChatSettings();
  const [error, setError] = useState('');
  const unsaved = form.formState.isDirty;
  useLeaveGuard(unsaved);

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      const saved = await save.mutateAsync(toChatSettingsRequest(values));
      form.reset(chatSettingsForm(saved));
      toast.success(t('savedToast'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    }
  });

  return (
    <Form {...form}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-6">
        <Section title={t('title')} description={t('description')}>
          <FormField
            control={form.control}
            name="enabled"
            render={({ field }) => (
              <FormItem layout="inline" label={t('switchedOn')} description={t('switchedOnHint')}>
                <Switch checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="origins"
            render={({ field }) => (
              <FormItem label={t('origins')} description={t('originsHint')}>
                <Textarea rows={3} spellCheck={false} {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="language"
            render={({ field }) => (
              <FormItem label={t('language')} description={t('languageHint')}>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger onBlur={field.onBlur} className="sm:w-60">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sv">{t('swedish')}</SelectItem>
                    <SelectItem value="en">{t('english')}</SelectItem>
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="tone"
            render={({ field }) => (
              <FormItem label={t('tone')} description={t('toneHint')} optional>
                <Input maxLength={TONE_MAX} {...field} />
              </FormItem>
            )}
          />
        </Section>

        <Section title={t('sections.leads')} description={t('sections.leadsDescription')}>
          <FormField
            control={form.control}
            name="handOffEmail"
            render={({ field }) => (
              <FormItem label={t('handOffEmail')} description={t('handOffEmailHint')} optional>
                <Input type="email" autoComplete="email" {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="visitorCopy"
            render={({ field }) => (
              <FormItem
                layout="inline"
                label={t('visitorCopy')}
                description={t.rich('visitorCopyHint', {
                  link: (chunks) => (
                    <Link href="/settings?tab=emails" className="text-accent-foreground underline underline-offset-4">
                      {chunks}
                    </Link>
                  ),
                })}
              >
                <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} onBlur={field.onBlur} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="weeklySummary"
            render={({ field }) => (
              <FormItem layout="inline" label={t('weeklySummary')} description={t('weeklySummaryHint')}>
                <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} onBlur={field.onBlur} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="conversationDays"
            render={({ field }) => (
              <FormItem label={t('keepFor')} description={t('keepForHint')}>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger onBlur={field.onBlur} className="sm:w-60">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CHAT_CONVERSATION_DAYS.map((days) => (
                      <SelectItem key={days} value={String(days)}>
                        {t('days', { days })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
        </Section>

        <Section title={t('sections.links')} description={t('sections.linksDescription')}>
          <FormField
            control={form.control}
            name="privacyUrl"
            render={({ field }) => (
              <FormItem label={t('privacyUrl')} description={t('privacyUrlHint')} optional>
                <Input type="url" maxLength={LINK_MAX} placeholder="https://www.example.se/integritet" {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="serviceLink"
            render={({ field }) => (
              <FormItem label={t('serviceLink')} description={t('serviceLinkHint', { placeholders: '{entity_slug}, {entity_name}, {service_slug}, {service_name}' })} optional>
                <Input maxLength={LINK_MAX} spellCheck={false} placeholder="https://www.example.se/pages/repairs/{entity_slug}" {...field} />
              </FormItem>
            )}
          />
          {hasTradeIn && (
            <FormField
              control={form.control}
              name="tradeInLink"
              render={({ field }) => (
                <FormItem label={t('tradeInLink')} description={t('tradeInLinkHint', { placeholders: '{entity_slug}, {entity_name}' })} optional>
                  <Input maxLength={LINK_MAX} spellCheck={false} placeholder="https://www.example.se/pages/sell/{entity_slug}" {...field} />
                </FormItem>
              )}
            />
          )}
        </Section>

        <Section title={t('sections.products')} description={t('productsDescription')}>
          <ProductFields control={form.control} onPlatform={(platform) => form.setValue('productStore', platform ? storeFor(form.getValues()) : form.getValues('productStore'), { shouldDirty: true })} />
        </Section>

        <FormError>{error}</FormError>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          {unsaved && <p className="text-sm text-muted-foreground">{t('unsaved')}</p>}
          <Button type="submit" loading={save.isPending}>
            {t('save')}
          </Button>
        </div>
      </form>
    </Form>
  );
}

/** The store's platform and, when one is chosen, which Allowed website the store is */
function ProductFields({ control, onPlatform }: { control: Control<ChatSettingsForm>; onPlatform: (platform: string) => void }) {
  const t = useTranslations('chat.settings');
  const [platform, originsText, store] = useWatch({ control, name: ['productPlatform', 'origins', 'productStore'] });
  const origins = originsFromText(originsText);
  // A saved store no longer among the websites stays choosable, so the contract's error shows on it
  const choices = store && !origins.includes(store) ? [store, ...origins] : origins;
  return (
    <>
      <FormField
        control={control}
        name="productPlatform"
        render={({ field }) => (
          <FormItem label={t('productPlatform')} description={t('productPlatformHint')}>
            <Select
              value={field.value || 'off'}
              onValueChange={(value) => {
                const next = value === 'off' ? '' : (value as ChatSettingsForm['productPlatform']);
                field.onChange(next);
                onPlatform(next);
              }}
            >
              <SelectTrigger onBlur={field.onBlur} className="sm:w-60">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">{t('productOff')}</SelectItem>
                <SelectItem value="shopify">Shopify</SelectItem>
                <SelectItem value="woocommerce">WooCommerce</SelectItem>
              </SelectContent>
            </Select>
          </FormItem>
        )}
      />
      {platform && (
        <FormField
          control={control}
          name="productStore"
          render={({ field }) => (
            <FormItem label={t('productStore')} description={t('productStoreHint')}>
              <Select value={field.value || undefined} onValueChange={field.onChange}>
                <SelectTrigger onBlur={field.onBlur}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {choices.map((origin) => (
                    <SelectItem key={origin} value={origin}>
                      {origin}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormItem>
          )}
        />
      )}
    </>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-5">{children}</div>
    </Card>
  );
}
