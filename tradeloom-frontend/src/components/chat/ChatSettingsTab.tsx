'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CHAT_CONVERSATION_DAYS, SaveChatSettingsSchema, type ChatConversationDays } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { chatApi } from '@/lib/api';
import { originsFromText } from '@/lib/chat-snippet';
import type { ChatSettings, ChatUsage } from '@/types';
import { Button, Card, CardHeader } from '@/components/ui';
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
});

/**
 * The chat's settings (docs/design/chatbot.md § 5): on or off, its language and tone,
 * where the widget may run, where contact forms go and how long conversations are kept;
 * this month's usage on top. How it looks and greets is the Look tab's (ChatLookTab).
 * Loaded once; the form owns its values until saved.
 */
export function ChatSettingsTab({ getToken, onError }: { getToken: () => string | null; onError: (message: string) => void }) {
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
        if (!cancelled) onError(err instanceof Error ? err.message : 'The chat settings could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError]);

  if (!form) return <p className="text-sm text-gray-500">Loading…</p>;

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
      .catch((err: unknown) => onError(err instanceof Error ? err.message : 'The chat settings could not be saved'))
      .finally(() => setIsSaving(false));
  };

  const usedShare = usage ? Math.min(100, Math.round((usage.messages / usage.allowance) * 100)) : 0;

  return (
    <div className="space-y-6">
      {usage && (
        <Card padding="sm">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-700">
              Answered this month: <strong>{usage.messages.toLocaleString()}</strong> of{' '}
              {usage.allowance.toLocaleString()} messages
            </span>
            <span className="text-gray-500">{usage.month}</span>
          </div>
          <div className="mt-2 h-2 rounded bg-gray-100">
            <div
              className={`h-2 rounded ${usedShare >= 100 ? 'bg-red-500' : usedShare >= 80 ? 'bg-amber-500' : 'bg-indigo-500'}`}
              style={{ width: `${usedShare}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-gray-500">
            When the month&apos;s messages are used up, visitors see the contact form instead of an answer.
          </p>
        </Card>
      )}

      <Card>
        <CardHeader
          title="The chat on your website"
          description="Visitors see the bot only while it is switched on, and only on the websites listed below. Its name, greeting, colour and place on the page are on the Look tab."
        />
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <label className="flex items-center gap-3 md:col-span-2">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => set('enabled', e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600"
            />
            <span className="text-sm font-medium text-gray-700">Switched on</span>
            <span className="text-xs text-gray-500">Switching on also reloads what the bot knows.</span>
          </label>

          <Field label="Language of the buttons and notes" hint="The bot answers in the visitor's language." error={errors.language}>
            <select className={inputClass} value={form.language} onChange={(e) => set('language', e.target.value as Form['language'])}>
              <option value="sv">Swedish</option>
              <option value="en">English</option>
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Tone" hint="Optional, e.g. “friendly and short, use du”." error={errors.tone}>
              <input className={inputClass} value={form.tone} maxLength={300} onChange={(e) => set('tone', e.target.value)} />
            </Field>
          </div>
          <Field label="Keep conversations for" hint="Then they are deleted, with their contact forms." error={errors.conversationDays}>
            <select
              className={inputClass}
              value={form.conversationDays}
              onChange={(e) => set('conversationDays', Number(e.target.value) as ChatConversationDays)}
            >
              {CHAT_CONVERSATION_DAYS.map((days) => (
                <option key={days} value={days}>
                  {days} days
                </option>
              ))}
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field
              label="Allowed websites"
              hint="One per line, the address without a path, e.g. https://www.example.se. Add both the www and the plain address if your site uses both."
              error={errors.allowedOrigins}
            >
              <textarea className={inputClass} rows={3} value={form.origins} onChange={(e) => set('origins', e.target.value)} />
            </Field>
          </div>
          <Field
            label="Contact forms go to"
            hint="Empty: the email address of your business profile."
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
              <span className="block text-sm font-medium text-gray-700">Email the visitor a confirmation</span>
              <span className="block text-xs text-gray-500">
                When a visitor sends the contact form with an email address, they get a short thank-you from your shop
                (at most one a day per address). It never repeats what they wrote. Change its text under{' '}
                <Link href="/settings?tab=emails" className="text-indigo-700 hover:underline">
                  Settings → Emails
                </Link>
                .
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
              <span className="block text-sm font-medium text-gray-700">Weekly summary</span>
              <span className="block text-xs text-gray-500">
                Every Monday, the shop&apos;s admins get last week&apos;s numbers by email: conversations, answers, contact
                requests and the questions the chat could not answer. Only for a week with visitors.
              </span>
            </span>
          </label>
          <Field label="Privacy page" hint="Linked under the bot's note that it is automated (https)." error={errors.privacyUrl}>
            <input type="url" className={inputClass} value={form.privacyUrl} onChange={(e) => set('privacyUrl', e.target.value)} />
          </Field>
          <div className="md:col-span-2">
            <Field
              label="Service page link"
              hint="Where a visitor reads about a service on your website; the bot gives it with its answer. Placeholders filled per service: {entity_slug}, {entity_name}, {service_slug}, {service_name}. Empty: no link."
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
                label="Trade-in page link"
                hint="Where a visitor sells a device to you on your website. The bot can estimate what you pay from your trade-in questions; the sale itself is made on this page, never in the chat. Placeholders filled per device: {entity_slug}, {entity_name}. Empty: no link."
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
        </div>
        <div className="mt-6 flex items-center gap-3">
          <Button onClick={save} disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save'}
          </Button>
          {savedAt && <span className="text-sm text-green-700">Saved</span>}
          {Object.keys(errors).length > 0 && <span className="text-sm text-red-600">Check the marked fields</span>}
        </div>
      </Card>
    </div>
  );
}
