'use client';

import { useEffect, useState } from 'react';
import { TRADE_IN_PLACEHOLDERS } from '@tradeloom/contracts';
import type { FaqItem } from '@tradeloom/contracts';
import { tradeInApi } from '@/lib/api';
import { Button, Card, FaqEditor, RichTextEditor, stripTrailingEmptyBlocks } from '@/components/ui';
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
  return (
    <p className="text-xs text-gray-500">
      Placeholders:{' '}
      {Object.entries(TRADE_IN_PLACEHOLDERS).map(([name, description]) => (
        <code key={name} title={description} className="mx-0.5 px-1 bg-gray-100 text-gray-700 rounded">{`{${name}}`}</code>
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
        if (!cancelled) onError(message(err, 'Failed to load the page templates'));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError]);

  if (!form) return <Card><p className="text-sm text-gray-500">Loading…</p></Card>;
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
      onError(message(err, 'Failed to save the page templates'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Templates</h2>
          <p className="text-sm text-gray-600">
            Every device&apos;s trade-in page uses these unless the device has its own text below. Saving re-syncs every
            priced device&apos;s entry.
          </p>
          <PlaceholderHint />
        </div>
        <div>
          <span id="pages-template-description" className="block text-sm font-medium text-gray-700 mb-1">Description</span>
          <RichTextEditor labelledBy="pages-template-description" value={form.descriptionTemplate} onChange={(html) => setForm({ ...form, descriptionTemplate: html })} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="seo-title-template">SEO title</label>
          <input id="seo-title-template" type="text" maxLength={500} value={form.seoTitleTemplate} onChange={(e) => setForm({ ...form, seoTitleTemplate: e.target.value })} className={inputClass} placeholder="Sälj din {entity_name} – få upp till {max_price}" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="seo-description-template">SEO description</label>
          <textarea id="seo-description-template" maxLength={500} rows={2} value={form.seoDescriptionTemplate} onChange={(e) => setForm({ ...form, seoDescriptionTemplate: e.target.value })} className={inputClass} />
        </div>
        <div className="border-t pt-4">
          <FaqEditor
            items={form.faq}
            onChange={(faq) => setForm({ ...form, faq })}
            hint="Shown on every trade-in page. Answers can use simple HTML; both can use the placeholders."
            questionPlaceholder="Question, e.g. Vad får jag för min {entity_name}?"
          />
        </div>
        <div className="flex justify-end">
          <Button onClick={save} disabled={!isDirty || isSaving}>{isSaving ? 'Saving…' : 'Save templates'}</Button>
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
      onError(message(err, 'Failed to load the device’s page'));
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
      onError(message(err, 'Failed to save the device’s texts'));
    } finally {
      setIsSaving(false);
    }
  };

  const isDirty = page !== null && form !== null && JSON.stringify(form) !== JSON.stringify(toOwnForm(page));

  return (
    <Card>
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">A device&apos;s own text</h2>
          <p className="text-sm text-gray-600">
            Optional. A filled field replaces the template for this device only; leave it empty to use the template.
          </p>
        </div>
        <div className="max-w-md">
          <EntityPicker value={entityId} onChange={(entity) => choose(entity?.id ?? '')} placeholder="Choose a device..." />
        </div>

        {form && page && (
          <>
            <div>
              <span id="pages-device-description" className="block text-sm font-medium text-gray-700 mb-1">Description</span>
              <RichTextEditor labelledBy="pages-device-description" value={form.description} onChange={(html) => setForm({ ...form, description: html })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="own-seo-title">SEO title</label>
              <input id="own-seo-title" type="text" maxLength={500} value={form.seoTitle} onChange={(e) => setForm({ ...form, seoTitle: e.target.value })} className={inputClass} placeholder="Empty: the template" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="own-seo-description">SEO description</label>
              <textarea id="own-seo-description" maxLength={500} rows={2} value={form.seoDescription} onChange={(e) => setForm({ ...form, seoDescription: e.target.value })} className={inputClass} placeholder="Empty: the template" />
            </div>
            <div className="flex justify-end">
              <Button onClick={save} disabled={!isDirty || isSaving}>{isSaving ? 'Saving…' : 'Save'}</Button>
            </div>

            <div className="border-t pt-4 space-y-2 text-sm">
              <h3 className="font-semibold text-gray-800">On the store</h3>
              {page.page === null ? (
                <p className="text-amber-700">This device has no base price, so it has no trade-in page.</p>
              ) : (
                <dl className="space-y-2">
                  <div><dt className="text-gray-500">SEO title</dt><dd>{page.page.seoTitle ?? '–'}</dd></div>
                  <div><dt className="text-gray-500">SEO description</dt><dd>{page.page.seoDescription ?? '–'}</dd></div>
                  <div><dt className="text-gray-500">Description</dt><dd>{page.page.description ? plainText(page.page.description) : '–'}</dd></div>
                  <div>
                    <dt className="text-gray-500">FAQ</dt>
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
