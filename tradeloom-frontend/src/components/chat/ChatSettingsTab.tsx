'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { CHAT_CONVERSATION_DAYS, SaveChatSettingsSchema, type ChatConversationDays } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { chatApi } from '@/lib/api';
import { originsFromText } from '@/lib/chat-snippet';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { monthLabel } from './chat-usage';
import type { ChatSettings, ChatUsage } from '@/types';
import { Button, Card, CardHeader } from '@/components/legacy';
import { ChatField as Field, chatInputClass as inputClass, fieldErrors } from './ChatField';

interface Form {
  enabled: boolean;
  tone: string;
  language: 'en' | 'sv';
  origins: string;
  handOffEmail: string;
  visitorCopy: boolean;
  weeklySummary: boolean;
  privacyUrl: string;
  serviceLink: string;
  tradeInLink: string;
  conversationDays: ChatConversationDays;
  productPlatform: '' | 'shopify' | 'woocommerce';
  productStore: string;
}

const toForm = (settings: ChatSettings): Form => ({
  enabled: settings.enabled,
  tone: settings.tone,
  language: settings.language,
  origins: settings.allowedOrigins.join('\n'),
  handOffEmail: settings.handOffEmail ?? '',
  visitorCopy: settings.visitorCopy,
  weeklySummary: settings.weeklySummary,
  privacyUrl: settings.privacyUrl ?? '',
  serviceLink: settings.serviceLink ?? '',
  tradeInLink: settings.tradeInLink ?? '',
  conversationDays: settings.conversationDays,
  productPlatform: settings.productPlatform ?? '',
  productStore: settings.productStore ?? '',
});

/**
 * The chat's settings (docs/design/chatbot.md § 5): on or off, its language and tone,
 * where the widget may run, where contact forms go and how long conversations are kept;
 * this month's usage on top. How it looks and greets is the Look tab's (ChatLookTab).
 * Loaded once; the form owns its values until saved.
 */
export function ChatSettingsTab({ getToken, onError }: { getToken: () => string | null; onError: (message: string) => void }) {
  const t = useTranslations('chat.settings');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const hasTradeIn = (useAuth().user?.features ?? []).includes('trade_in');
  const [form, setForm] = useState<Form | null>(null);
  const [usage, setUsage] = useState<ChatUsage | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    Promise.all([chatApi.getSettings(token), chatApi.getUsage(token)])
      .then(([settings, month]) => {
        if (cancelled) return;
        setForm(toForm(settings));
        setUsage(month);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : t('loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, t]);

  if (!form) return <p className="text-sm text-gray-500">{tc('loading')}</p>;

  const set = <K extends keyof Form>(name: K, value: Form[K]) => {
    setForm({ ...form, [name]: value });
    setSavedAt(null);
  };

  const save = () => {
    const token = getToken();
    if (!token) return;
    const parsed = SaveChatSettingsSchema.safeParse({
      enabled: form.enabled,
      tone: form.tone,
      language: form.language,
      allowedOrigins: originsFromText(form.origins),
      handOffEmail: form.handOffEmail.trim() || null,
      visitorCopy: form.visitorCopy,
      weeklySummary: form.weeklySummary,
      privacyUrl: form.privacyUrl.trim() || null,
      serviceLink: form.serviceLink.trim() || null,
      tradeInLink: form.tradeInLink.trim() || null,
      conversationDays: form.conversationDays,
      productPlatform: form.productPlatform || null,
      productStore: form.productPlatform ? form.productStore || null : null,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    setIsSaving(true);
    chatApi
      .saveSettings(token, parsed.data)
      .then((saved) => {
        setForm(toForm(saved));
        setSavedAt(Date.now());
      })
      .catch((err: unknown) => onError(err instanceof Error ? err.message : t('saveFailed')))
      .finally(() => setIsSaving(false));
  };

  const origins = originsFromText(form.origins);
  const choosePlatform = (platform: Form['productPlatform']) => {
    setForm({
      ...form,
      productPlatform: platform,
      // The first Allowed website, until the shop picks another
      productStore: platform && !form.productStore ? (origins[0] ?? '') : form.productStore,
    });
    setSavedAt(null);
  };

  const usedShare = usage ? Math.min(100, Math.round((usage.messages / usage.allowance) * 100)) : 0;

  return (
    <div className="space-y-6">
      {usage && (
        <Card padding="sm">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-700">
              {t.rich('answeredThisMonth', {
                answered: usage.messages.toLocaleString(locale),
                allowance: usage.allowance.toLocaleString(locale),
                strong: (chunks) => <strong>{chunks}</strong>,
              })}
            </span>
            <span className="text-gray-500">{monthLabel(usage.month, locale)}</span>
          </div>
          <div className="mt-2 h-2 rounded bg-gray-100">
            <div
              className={`h-2 rounded ${usedShare >= 100 ? 'bg-red-500' : usedShare >= 80 ? 'bg-amber-500' : 'bg-indigo-500'}`}
              style={{ width: `${usedShare}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-gray-500">
            {t('usedUpNote')}
          </p>
        </Card>
      )}

      <Card>
        <CardHeader
          title={t('title')}
          description={t('description')}
        />
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <label className="flex items-center gap-3 md:col-span-2">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => set('enabled', e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600"
            />
            <span className="text-sm font-medium text-gray-700">{t('switchedOn')}</span>
            <span className="text-xs text-gray-500">{t('switchedOnHint')}</span>
          </label>

          <Field label={t('language')} hint={t('languageHint')} error={errors.language}>
            <select className={inputClass} value={form.language} onChange={(e) => set('language', e.target.value as Form['language'])}>
              <option value="sv">{t('swedish')}</option>
              <option value="en">{t('english')}</option>
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field label={t('tone')} hint={t('toneHint')} error={errors.tone}>
              <input className={inputClass} value={form.tone} maxLength={300} onChange={(e) => set('tone', e.target.value)} />
            </Field>
          </div>
          <Field label={t('keepFor')} hint={t('keepForHint')} error={errors.conversationDays}>
            <select
              className={inputClass}
              value={form.conversationDays}
              onChange={(e) => set('conversationDays', Number(e.target.value) as ChatConversationDays)}
            >
              {CHAT_CONVERSATION_DAYS.map((days) => (
                <option key={days} value={days}>
                  {t('days', { days })}
                </option>
              ))}
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field
              label={t('origins')}
              hint={t('originsHint')}
              error={errors.allowedOrigins}
            >
              <textarea className={inputClass} rows={3} value={form.origins} onChange={(e) => set('origins', e.target.value)} />
            </Field>
          </div>
          <Field
            label={t('handOffEmail')}
            hint={t('handOffEmailHint')}
            error={errors.handOffEmail}
          >
            <input type="email" className={inputClass} value={form.handOffEmail} onChange={(e) => set('handOffEmail', e.target.value)} />
          </Field>
          <label className="flex items-start gap-3 md:col-span-2">
            <input
              type="checkbox"
              checked={form.visitorCopy}
              onChange={(e) => set('visitorCopy', e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600"
            />
            <span>
              <span className="block text-sm font-medium text-gray-700">{t('visitorCopy')}</span>
              <span className="block text-xs text-gray-500">
                {t.rich('visitorCopyHint', {
                  link: (chunks) => (
                    <Link href="/settings?tab=emails" className="text-indigo-700 underline">
                      {chunks}
                    </Link>
                  ),
                })}
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 md:col-span-2">
            <input
              type="checkbox"
              checked={form.weeklySummary}
              onChange={(e) => set('weeklySummary', e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600"
            />
            <span>
              <span className="block text-sm font-medium text-gray-700">{t('weeklySummary')}</span>
              <span className="block text-xs text-gray-500">
                {t('weeklySummaryHint')}
              </span>
            </span>
          </label>
          <Field label={t('privacyUrl')} hint={t('privacyUrlHint')} error={errors.privacyUrl}>
            <input type="url" className={inputClass} value={form.privacyUrl} onChange={(e) => set('privacyUrl', e.target.value)} />
          </Field>
          <div className="md:col-span-2">
            <Field
              label={t('serviceLink')}
              hint={t('serviceLinkHint', { placeholders: '{entity_slug}, {entity_name}, {service_slug}, {service_name}' })}
              error={errors.serviceLink}
            >
              <input
                type="text"
                className={inputClass}
                maxLength={500}
                placeholder="https://www.example.com/pages/repairs/{entity_slug}"
                value={form.serviceLink}
                onChange={(e) => set('serviceLink', e.target.value)}
              />
            </Field>
          </div>
          {hasTradeIn && (
            <div className="md:col-span-2">
              <Field
                label={t('tradeInLink')}
                hint={t('tradeInLinkHint', { placeholders: '{entity_slug}, {entity_name}' })}
                error={errors.tradeInLink}
              >
                <input
                  type="text"
                  className={inputClass}
                  maxLength={500}
                  placeholder="https://www.example.com/pages/sell/{entity_slug}"
                  value={form.tradeInLink}
                  onChange={(e) => set('tradeInLink', e.target.value)}
                />
              </Field>
            </div>
          )}
          <Field label={t('productPlatform')} hint={t('productPlatformHint')} error={errors.productPlatform}>
            <select
              className={inputClass}
              value={form.productPlatform}
              onChange={(e) => choosePlatform(e.target.value as Form['productPlatform'])}
            >
              <option value="">{t('productOff')}</option>
              <option value="shopify">Shopify</option>
              <option value="woocommerce">WooCommerce</option>
            </select>
          </Field>
          {form.productPlatform && (
            <Field label={t('productStore')} hint={t('productStoreHint')} error={errors.productStore}>
              <select
                className={inputClass}
                value={form.productStore}
                onChange={(e) => set('productStore', e.target.value)}
              >
                {!origins.includes(form.productStore) && <option value={form.productStore}>{form.productStore || '—'}</option>}
                {origins.map((origin) => (
                  <option key={origin} value={origin}>
                    {origin}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <div className="mt-6 flex items-center gap-3">
          <Button onClick={save} disabled={isSaving}>
            {isSaving ? tc('saving') : tc('save')}
          </Button>
          {savedAt && <span className="text-sm text-green-700">{tc('saved')}</span>}
          {Object.keys(errors).length > 0 && <span className="text-sm text-red-600">{tc('checkFields')}</span>}
        </div>
      </Card>
    </div>
  );
}
