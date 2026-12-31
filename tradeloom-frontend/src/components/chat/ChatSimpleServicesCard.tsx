'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { MAX_CHAT_SIMPLE_SERVICES } from '@tradeloom/contracts';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { businessProfileApi, chatApi } from '@/lib/api';
import { downloadCSV, generateCSV } from '@/lib/csv';
import type { ChatSimpleService } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/legacy';
import {
  EMPTY_SIMPLE_SERVICE,
  byCategory,
  simplePrice,
  simpleServiceData,
  toSimpleServiceForm,
  type SimplePriceError,
  type SimpleServiceForm,
} from './chat-simple-service';
import { simpleServiceCsv } from './simple-service-csv';
import { ChatSimpleServicesImportModal } from './ChatSimpleServicesImportModal';

const inputClass =
  'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500';

/**
 * A chat-only shop's own services with prices (docs/design/chatbot.md § 2): what the bot
 * quotes when the shop has no catalog in Tradeloom. Each one reaches the bot as soon as it
 * is saved.
 */
export function ChatSimpleServicesCard({
  getToken,
  onError,
  onChanged,
}: {
  getToken: () => string | null;
  onError: (message: string) => void;
  onChanged: () => void;
}) {
  const t = useTranslations('chat.simpleServices');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const [services, setServices] = useState<ChatSimpleService[] | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<{ id: string | null; form: SimpleServiceForm } | null>(null);
  const [priceError, setPriceError] = useState<SimplePriceError | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getSimpleServices(token)
      .then((list) => {
        if (!cancelled) setServices(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : t('loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, reload, t]);

  const run = (action: (token: string) => Promise<unknown>, failure: string, after?: () => void) => {
    const token = getToken();
    if (!token) return;
    setBusy(true);
    action(token)
      .then(() => {
        after?.();
        setReload((n) => n + 1);
        onChanged();
      })
      .catch((err: unknown) => onError(err instanceof Error ? err.message : failure))
      .finally(() => setBusy(false));
  };

  // The file the import reads; prices with a decimal comma where the separator is ';' (Swedish Excel)
  const exportCsv = () => {
    const token = getToken();
    if (!token || !services) return;
    businessProfileApi
      .csvSeparator(token)
      .then((separator) => {
        const { headers, rows } = simpleServiceCsv(services, separator === ';');
        downloadCSV(generateCSV(headers, rows, separator), 'services.csv');
      })
      .catch((err: unknown) => onError(err instanceof Error ? err.message : t('exportFailed')));
  };

  const open = (id: string | null, form: SimpleServiceForm) => {
    setPriceError(null);
    setEditing({ id, form });
  };
  const set = <K extends keyof SimpleServiceForm>(key: K, value: SimpleServiceForm[K]) =>
    setEditing((current) => (current ? { ...current, form: { ...current.form, [key]: value } } : current));

  const save = () => {
    if (!editing) return;
    const checked = simpleServiceData(editing.form);
    if ('error' in checked) {
      setPriceError(checked.error);
      return;
    }
    const { data } = checked;
    run(
      (token) => (editing.id ? chatApi.updateSimpleService(token, editing.id, data) : chatApi.createSimpleService(token, data)),
      t('saveFailed'),
      () => setEditing(null),
    );
  };

  return (
    <Card>
      <CardHeader
        title={t('title')}
        description={t('description')}
        actions={
          services ? (
            <div className="flex gap-2 whitespace-nowrap">
              {services.length > 0 && (
                <Button size="sm" variant="secondary" onClick={exportCsv}>
                  {t('exportCsv')}
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setImporting(true)}>
                {t('importCsv')}
              </Button>
              {services.length < MAX_CHAT_SIMPLE_SERVICES && (
                <Button size="sm" onClick={() => open(null, EMPTY_SIMPLE_SERVICE)}>
                  {t('add')}
                </Button>
              )}
            </div>
          ) : undefined
        }
      />
      {notice && (
        <p className="mt-3 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          {notice}
          <button onClick={() => setNotice(null)} className="ml-2 text-green-700 hover:text-green-900" aria-label={tc('dismiss')}>
            ×
          </button>
        </p>
      )}
      <ChatSimpleServicesImportModal
        isOpen={importing}
        onClose={() => setImporting(false)}
        getToken={getToken}
        onImported={(result) => {
          setImporting(false);
          setNotice(
            t('imported', { created: result.created, updated: result.updated, removed: result.removed }),
          );
          setReload((n) => n + 1);
          onChanged();
        }}
      />
      {!services ? (
        <p className="mt-4 text-sm text-gray-500">{tc('loading')}</p>
      ) : services.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">{t('none')}</p>
      ) : (
        <table className="mt-4 min-w-full divide-y divide-gray-200 text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500">
              <th className="py-2 pr-4">{t('service')}</th>
              <th className="py-2 pr-4 text-right">{t('price')}</th>
              <th className="py-2 pr-4">{t('time')}</th>
              <th className="py-2"><span className="sr-only">{t('actions')}</span></th>
            </tr>
          </thead>
          {byCategory(services).map((group) => (
          <tbody key={group.category ?? ''} className="divide-y divide-gray-100">
            {services.some((service) => service.category) && (
              <tr>
                <th colSpan={4} className="bg-gray-50 px-2 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
                  {group.category ?? t('other')}
                </th>
              </tr>
            )}
            {group.services.map((service) => (
              <tr key={service.id}>
                <td className="py-2 pr-4">
                  <p className="font-medium text-gray-900">{service.name}</p>
                  {service.description && <p className="mt-0.5 line-clamp-2 text-gray-600">{service.description}</p>}
                  {service.link && (
                    <a href={service.link} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-700 hover:underline">
                      {service.link}
                    </a>
                  )}
                </td>
                <td className="py-2 pr-4 text-right tabular-nums whitespace-nowrap">{t(`priceText.${simplePrice(service, locale).key}`, simplePrice(service, locale).values)}</td>
                <td className="py-2 pr-4 text-gray-600">{service.duration ?? '—'}</td>
                <td className="py-2">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => open(service.id, toSimpleServiceForm(service))}>
                      {t('edit')}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(t('confirmRemove', { name: service.name }))) {
                          run((token) => chatApi.deleteSimpleService(token, service.id), t('removeFailed'));
                        }
                      }}
                    >
                      {t('remove')}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          ))}
        </table>
      )}

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t('editTitle') : t('addTitle')} size="lg">
        {editing && (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <label className="block">
              <span className="text-sm font-medium text-gray-700">{t('service')}</span>
              <input
                className={inputClass}
                value={editing.form.name}
                maxLength={100}
                placeholder={t('namePlaceholder')}
                onChange={(e) => set('name', e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">{t('category')}</span>
              <input
                className={inputClass}
                value={editing.form.category}
                maxLength={60}
                list="chat-service-categories"
                placeholder={t('categoryPlaceholder')}
                onChange={(e) => set('category', e.target.value)}
              />
              <datalist id="chat-service-categories">
                {[...new Set((services ?? []).map((service) => service.category).filter((category): category is string => !!category))].map(
                  (category) => (
                    <option key={category} value={category} />
                  ),
                )}
              </datalist>
              <span className="mt-1 block text-xs text-gray-500">{t('categoryHint')}</span>
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block">
                <span className="text-sm font-medium text-gray-700">{t('price')}</span>
                <input
                  className={inputClass}
                  value={editing.form.price}
                  inputMode="decimal"
                  placeholder="499"
                  onChange={(e) => {
                    setPriceError(null);
                    set('price', e.target.value);
                  }}
                />
                <span className={`mt-1 block text-xs ${priceError ? 'text-red-600' : 'text-gray-500'}`}>
                  {priceError ? t(`errors.${priceError}`) : t('priceHint')}
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-gray-700">{t('priceTo')}</span>
                <input
                  className={inputClass}
                  value={editing.form.priceTo}
                  inputMode="decimal"
                  placeholder="900"
                  onChange={(e) => {
                    setPriceError(null);
                    set('priceTo', e.target.value);
                  }}
                />
                <span className="mt-1 block text-xs text-gray-500">{t('priceToHint')}</span>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-gray-700">{t('time')}</span>
                <input
                  className={inputClass}
                  value={editing.form.duration}
                  maxLength={60}
                  placeholder="30–45 min"
                  onChange={(e) => set('duration', e.target.value)}
                />
              </label>
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                // A range already says where the price starts
                checked={editing.form.priceIsFrom && !editing.form.priceTo.trim()}
                disabled={!!editing.form.priceTo.trim()}
                onChange={(e) => set('priceIsFrom', e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-indigo-600"
              />
              <span className="text-sm text-gray-700">{t('priceIsFrom')}</span>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">{t('about')}</span>
              <textarea
                className={inputClass}
                rows={3}
                value={editing.form.description}
                maxLength={1000}
                placeholder={t('aboutPlaceholder')}
                onChange={(e) => set('description', e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">{t('link')}</span>
              <input
                type="url"
                className={inputClass}
                value={editing.form.link}
                maxLength={500}
                placeholder="https://www.example.se/tjanster/dackbyte"
                onChange={(e) => set('link', e.target.value)}
              />
              <span className="mt-1 block text-xs text-gray-500">{t('linkHint')}</span>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">{t('bookingLink')}</span>
              <input
                type="url"
                className={inputClass}
                value={editing.form.bookingLink}
                maxLength={500}
                placeholder="https://boka.example.se/dackbyte"
                onChange={(e) => set('bookingLink', e.target.value)}
              />
              <span className="mt-1 block text-xs text-gray-500">
                {t('bookingLinkHint')}
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                {tc('cancel')}
              </Button>
              <Button type="submit" disabled={busy || !editing.form.name.trim()}>
                {tc('save')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
