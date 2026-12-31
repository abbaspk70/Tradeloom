'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import {
  EMAIL_BODY_MAX_LENGTH,
  EMAIL_PLACEHOLDERS,
  EMAIL_SUBJECT_MAX_LENGTH,
  unknownPlaceholders,
} from '@tradeloom/contracts';
import { emailTemplateApi } from '@/lib/api';
import type { EmailKind, EmailPreview, EmailTemplate } from '@/types';
import { Button, Card, CardHeader } from '@/components/legacy';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { placeholderMessage } from './email-placeholders';

const inputClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm disabled:bg-gray-50 disabled:text-gray-600';

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/**
 * The texts of the emails Tradeloom sends for the shop: one subject and text per email,
 * with placeholders. Tradeloom keeps the layout, the shop's name on top and the footer
 * (Business profile). Admins change them; everyone can preview.
 */
export function EmailTemplatesTab({
  getToken,
  canEdit,
}: {
  getToken: () => string | null;
  canEdit: boolean;
}) {
  const t = useTranslations('settings.emails');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [kind, setKind] = useState<EmailKind | null>(null);
  const [form, setForm] = useState({ subject: '', body: '' });
  const [preview, setPreview] = useState<EmailPreview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'reset' | 'preview' | null>(null);
  const [message, setMessage] = useState({ type: '', text: '' });
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const current = templates.find((template) => template.kind === kind) ?? null;
  const isDirty = !!current && (form.subject !== current.subject || form.body !== current.body);
  const unknown = kind ? unknownPlaceholders(kind, `${form.subject}\n${form.body}`) : [];

  const show = (template: EmailTemplate) => {
    setKind(template.kind);
    setForm({ subject: template.subject, body: template.body });
    setPreview(null);
  };

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    emailTemplateApi
      .getAll(token)
      .then((list) => {
        if (cancelled) return;
        setTemplates(list);
        if (list[0]) show(list[0]);
      })
      .catch((err: unknown) => {
        if (!cancelled) setMessage({ type: 'error', text: errorText(err, t('loadFailed')) });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, t]);

  const choose = (template: EmailTemplate) => {
    if (template.kind === kind) return;
    if (isDirty && !window.confirm(t('confirmLeave'))) return;
    setMessage({ type: '', text: '' });
    show(template);
  };

  const replaceTemplate = (saved: EmailTemplate) => {
    setTemplates((list) => list.map((template) => (template.kind === saved.kind ? saved : template)));
    show(saved);
  };

  const run = async (action: 'save' | 'reset' | 'preview') => {
    const token = getToken();
    if (!token || !kind) return;
    if (action === 'reset' && !window.confirm(t('confirmReset'))) {
      return;
    }
    setBusy(action);
    setMessage({ type: '', text: '' });
    try {
      if (action === 'preview') {
        setPreview(await emailTemplateApi.preview(token, kind, form));
      } else if (action === 'save') {
        replaceTemplate(await emailTemplateApi.save(token, kind, form));
        setMessage({ type: 'success', text: t('saved') });
      } else {
        replaceTemplate(await emailTemplateApi.reset(token, kind));
        setMessage({ type: 'success', text: t('resetDone') });
      }
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, t('failed')) });
    } finally {
      setBusy(null);
    }
  };

  // A placeholder goes in at the cursor of the text
  const insert = (name: string) => {
    const textarea = bodyRef.current;
    const placeholder = `{${name}}`;
    const start = textarea?.selectionStart ?? form.body.length;
    const end = textarea?.selectionEnd ?? form.body.length;
    setForm({ ...form, body: form.body.slice(0, start) + placeholder + form.body.slice(end) });
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(start + placeholder.length, start + placeholder.length);
    });
  };

  return (
    <Card>
      <CardHeader
        title={t('title')}
        description={t('description')}
      />

      {message.text && (
        <div
          className={`mb-4 px-4 py-3 rounded-lg text-sm ${
            message.type === 'success'
              ? 'bg-green-50 text-green-700 border border-green-200'
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}
        >
          {message.text}
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-gray-500">{tc('loading')}</p>
      ) : (
        kind &&
        current && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label={t('title')}>
              {templates.map((template) => (
                <button
                  key={template.kind}
                  type="button"
                  role="tab"
                  aria-selected={template.kind === kind}
                  onClick={() => choose(template)}
                  className={`px-3 py-1.5 text-sm rounded-lg border ${
                    template.kind === kind
                      ? 'bg-blue-50 border-blue-300 text-blue-700'
                      : 'border-gray-300 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {t(`kinds.${template.kind}`)}
                </button>
              ))}
            </div>

            <p className="text-xs text-gray-500">
              {current.isDefault
                ? t('defaultText')
                : t('ownText', { time: current.updatedAt ? new Date(current.updatedAt).toLocaleString(locale) : '' })}
              {isDirty && ` ${t('unsaved')}`}
            </p>

            <div>
              <label htmlFor="email-subject" className="block text-sm font-medium text-gray-700 mb-1">
                {t('subject')}
              </label>
              <input
                id="email-subject"
                type="text"
                maxLength={EMAIL_SUBJECT_MAX_LENGTH}
                value={form.subject}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="email-body" className="block text-sm font-medium text-gray-700 mb-1">
                {t('text')}
              </label>
              <textarea
                id="email-body"
                ref={bodyRef}
                rows={16}
                maxLength={EMAIL_BODY_MAX_LENGTH}
                value={form.body}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <p className="mt-1 text-xs text-gray-500">
                {t.rich('formatHint', {
                  heading: '## ',
                  one: '1.',
                  two: '2.',
                  bold: '**text**',
                  code: (chunks) => <code>{chunks}</code>,
                })}
              </p>
            </div>

            <div>
              <p className="text-sm font-medium text-gray-700 mb-1">{t('placeholders')}</p>
              <div className="flex flex-wrap gap-2">
                {Object.keys(EMAIL_PLACEHOLDERS[kind]).map((name) => (
                  <button
                    key={name}
                    type="button"
                    title={t(placeholderMessage(kind, name) as Parameters<typeof t>[0])}
                    disabled={!canEdit}
                    onClick={() => insert(name)}
                    className="px-2 py-1 text-xs font-mono rounded border border-gray-300 bg-gray-50 text-gray-700 hover:bg-gray-100 disabled:cursor-default disabled:hover:bg-gray-50"
                  >
                    {`{${name}}`}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-gray-500">
                {canEdit ? t('placeholdersHintEdit') : t('placeholdersHint')}
              </p>
              {unknown.length > 0 && (
                <p className="mt-1 text-sm text-red-600">
                  {t('unknown', { names: unknown.map((name) => `{${name}}`).join(', ') })}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              {canEdit && (
                <Button
                  onClick={() => run('save')}
                  isLoading={busy === 'save'}
                  disabled={busy !== null || !isDirty || unknown.length > 0}
                >
                  {tc('save')}
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => run('preview')}
                isLoading={busy === 'preview'}
                disabled={busy !== null || unknown.length > 0}
              >
                {t('preview')}
              </Button>
              {canEdit && !current.isDefault && (
                <Button
                  variant="ghost"
                  onClick={() => run('reset')}
                  isLoading={busy === 'reset'}
                  disabled={busy !== null}
                >
                  {t('reset')}
                </Button>
              )}
            </div>
            {!canEdit && <p className="text-sm text-gray-500">{t('adminsOnly')}</p>}

            {preview && (
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <p className="px-4 py-2 text-sm bg-gray-50 border-b border-gray-200">
                  <span className="text-gray-500">{t('subjectLabel')}</span> <span className="font-medium">{preview.subject}</span>
                  <span className="ml-2 text-xs text-gray-500">{t('previewNote')}</span>
                </p>
                {/* sandbox: the email's HTML runs no script and opens nothing */}
                <iframe title={t('previewTitle')} sandbox="" srcDoc={preview.html} className="w-full h-[820px] bg-white" />
              </div>
            )}
          </div>
        )
      )}
    </Card>
  );
}
