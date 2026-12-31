'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { TRADE_IN_PLACEHOLDERS } from '@tradeloom/contracts';
import type { FaqItem } from '@tradeloom/contracts';
import { tradeInApi } from '@/lib/api';
import { Button, Card, FaqEditor, RichTextEditor, stripTrailingEmptyBlocks } from '@/components/legacy';
import { EntityPicker } from '@/components/entities/EntityPicker';
import type { TradeInPage } from '@/types';

interface PagesTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

// The page's HTML as plain text, for the preview (the store renders the HTML). A
// parsed document runs no scripts and loads nothing; entities such as &amp; decode.
const plainText = (html: string) =>
  (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim();

const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm';

function PlaceholderHint() {
  const t = useTranslations('tradeIn.pages');
  return (
    <p className="text-xs text-gray-500">
      {t('placeholders')}{' '}
      {Object.keys(TRADE_IN_PLACEHOLDERS).map((name) => (
        <code key={name} title={t(`placeholder.${name as keyof typeof TRADE_IN_PLACEHOLDERS}`)} className="mx-0.5 px-1 bg-gray-100 text-gray-700 rounded">{`{${name}}`}</code>
      ))}
    </p>
  );
}

interface TemplateForm {
  descriptionTemplate: string;
  seoTitleTemplate: string;
  seoDescriptionTemplate: string;
  faq: FaqItem[];
}

/** The texts every trade-in page uses unless the device has its own, and the shared FAQ. */
function TemplatesCard({ getToken, onError }: PagesTabProps) {
  const t = useTranslations('tradeIn.pages');
  const tc = useTranslations('common');
  const [form, setForm] = useState<TemplateForm | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    tradeInApi
      .getPageTemplates(token)
      .then((templates) => {
        if (cancelled) return;
        const loaded = {
          descriptionTemplate: templates.descriptionTemplate ?? '',
          seoTitleTemplate: templates.seoTitleTemplate ?? '',
          seoDescriptionTemplate: templates.seoDescriptionTemplate ?? '',
          faq: templates.faq,
        };
        setForm(loaded);
        setSaved(JSON.stringify(loaded));
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(message(err, t('templatesLoadFailed')));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, t]);

  if (!form) return <Card><p className="text-sm text-gray-500">{tc('loading')}</p></Card>;
  const isDirty = JSON.stringify(form) !== saved;

  const save = async () => {
    const token = getToken();
    if (!token) return;
    try {
      setIsSaving(true);
      const templates = await tradeInApi.savePageTemplates(token, {
        descriptionTemplate: stripTrailingEmptyBlocks(form.descriptionTemplate) || null,
        seoTitleTemplate: form.seoTitleTemplate.trim() || null,
        seoDescriptionTemplate: form.seoDescriptionTemplate.trim() || null,
        faq: form.faq.filter((item) => item.question.trim() && item.answer.trim()),
      });
      const loaded = {
        descriptionTemplate: templates.descriptionTemplate ?? '',
        seoTitleTemplate: templates.seoTitleTemplate ?? '',
        seoDescriptionTemplate: templates.seoDescriptionTemplate ?? '',
        faq: templates.faq,
      };
      setForm(loaded);
      setSaved(JSON.stringify(loaded));
    } catch (err) {
      onError(message(err, t('templatesSaveFailed')));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">{t('templates')}</h2>
          <p className="text-sm text-gray-600">
            {t('templatesHint')}
          </p>
          <PlaceholderHint />
        </div>
        <div>
          <span id="pages-template-description" className="block text-sm font-medium text-gray-700 mb-1">{t('description')}</span>
          <RichTextEditor labelledBy="pages-template-description" value={form.descriptionTemplate} onChange={(html) => setForm({ ...form, descriptionTemplate: html })} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="seo-title-template">{t('seoTitle')}</label>
          <input id="seo-title-template" type="text" maxLength={500} value={form.seoTitleTemplate} onChange={(e) => setForm({ ...form, seoTitleTemplate: e.target.value })} className={inputClass} placeholder="Sälj din {entity_name} – få upp till {max_price}" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="seo-description-template">{t('seoDescription')}</label>
          <textarea id="seo-description-template" maxLength={500} rows={2} value={form.seoDescriptionTemplate} onChange={(e) => setForm({ ...form, seoDescriptionTemplate: e.target.value })} className={inputClass} />
        </div>
        <div className="border-t pt-4">
          <FaqEditor
            items={form.faq}
            onChange={(faq) => setForm({ ...form, faq })}
            hint={t('faqHint')}
            questionPlaceholder={t('faqQuestionPlaceholder', { example: 'Vad får jag för min {entity_name}?' })}
          />
        </div>
        <div className="flex justify-end">
          <Button onClick={save} disabled={!isDirty || isSaving}>{isSaving ? t('saving') : t('saveTemplates')}</Button>
        </div>
      </div>
    </Card>
  );
}

interface OwnForm {
  description: string;
  seoTitle: string;
  seoDescription: string;
}

const toOwnForm = (page: TradeInPage): OwnForm => ({
  description: page.own.description ?? '',
  seoTitle: page.own.seoTitle ?? '',
  seoDescription: page.own.seoDescription ?? '',
});

/** One device's own texts, and its page as the store gets it. */
function DevicePageCard({ getToken, onError }: PagesTabProps) {
  const t = useTranslations('tradeIn.pages');
  const [entityId, setEntityId] = useState('');
  const [page, setPage] = useState<TradeInPage | null>(null);
  const [form, setForm] = useState<OwnForm | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const show = (loaded: TradeInPage) => {
    setPage(loaded);
    setForm(toOwnForm(loaded));
  };

  const choose = async (id: string) => {
    setEntityId(id);
    setPage(null);
    setForm(null);
    const token = getToken();
    if (!id || !token) return;
    try {
      show(await tradeInApi.getPage(token, id));
    } catch (err) {
      onError(message(err, t('pageLoadFailed')));
    }
  };

  const save = async () => {
    const token = getToken();
    if (!token || !form) return;
    try {
      setIsSaving(true);
      show(
        await tradeInApi.savePage(token, entityId, {
          description: stripTrailingEmptyBlocks(form.description) || null,
          seoTitle: form.seoTitle.trim() || null,
          seoDescription: form.seoDescription.trim() || null,
        }),
      );
    } catch (err) {
      onError(message(err, t('pageSaveFailed')));
    } finally {
      setIsSaving(false);
    }
  };

  const isDirty = page !== null && form !== null && JSON.stringify(form) !== JSON.stringify(toOwnForm(page));

  return (
    <Card>
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">{t('ownText')}</h2>
          <p className="text-sm text-gray-600">
            {t('ownTextHint')}
          </p>
        </div>
        <div className="max-w-md">
          <label htmlFor="pages-device-picker" className="sr-only">{t('device')}</label>
          <EntityPicker id="pages-device-picker" value={entityId} onChange={(entity) => choose(entity?.id ?? '')} placeholder={t('chooseDevice')} />
        </div>

        {form && page && (
          <>
            <div>
              <span id="pages-device-description" className="block text-sm font-medium text-gray-700 mb-1">{t('description')}</span>
              <RichTextEditor labelledBy="pages-device-description" value={form.description} onChange={(html) => setForm({ ...form, description: html })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="own-seo-title">{t('seoTitle')}</label>
              <input id="own-seo-title" type="text" maxLength={500} value={form.seoTitle} onChange={(e) => setForm({ ...form, seoTitle: e.target.value })} className={inputClass} placeholder={t('emptyUsesTemplate')} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="own-seo-description">{t('seoDescription')}</label>
              <textarea id="own-seo-description" maxLength={500} rows={2} value={form.seoDescription} onChange={(e) => setForm({ ...form, seoDescription: e.target.value })} className={inputClass} placeholder={t('emptyUsesTemplate')} />
            </div>
            <div className="flex justify-end">
              <Button onClick={save} disabled={!isDirty || isSaving}>{isSaving ? t('saving') : t('save')}</Button>
            </div>

            <div className="border-t pt-4 space-y-2 text-sm">
              <h3 className="font-semibold text-gray-800">{t('onStore')}</h3>
              {page.page === null ? (
                <p className="text-amber-700">{t('noBasePrice')}</p>
              ) : (
                <dl className="space-y-2">
                  <div><dt className="text-gray-500">{t('seoTitle')}</dt><dd>{page.page.seoTitle ?? '–'}</dd></div>
                  <div><dt className="text-gray-500">{t('seoDescription')}</dt><dd>{page.page.seoDescription ?? '–'}</dd></div>
                  <div><dt className="text-gray-500">{t('description')}</dt><dd>{page.page.description ? plainText(page.page.description) : '–'}</dd></div>
                  <div>
                    <dt className="text-gray-500">{t('faq')}</dt>
                    <dd>
                      {page.page.faq.length === 0 ? '–' : (
                        <ul className="list-disc pl-5">
                          {page.page.faq.map((item, idx) => <li key={idx}>{item.question}</li>)}
                        </ul>
                      )}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

/** The trade-in pages' texts: templates, the shared FAQ and a device's own (step 5). */
export function PagesTab(props: PagesTabProps) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
      <TemplatesCard {...props} />
      <DevicePageCard {...props} />
    </div>
  );
}
