'use client';

import { useEffect, useState } from 'react';
import { MAX_CHAT_SIMPLE_SERVICES } from '@tradeloom/contracts';
import { businessProfileApi, chatApi } from '@/lib/api';
import { downloadCSV, generateCSV } from '@/lib/csv';
import type { ChatSimpleService } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/ui';
import {
  EMPTY_SIMPLE_SERVICE,
  byCategory,
  simplePriceText,
  simpleServiceData,
  toSimpleServiceForm,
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
  const [services, setServices] = useState<ChatSimpleService[] | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<{ id: string | null; form: SimpleServiceForm } | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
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
        if (!cancelled) onError(err instanceof Error ? err.message : 'The services could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, reload]);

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
      .catch((err: unknown) => onError(err instanceof Error ? err.message : 'The file could not be made'));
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
      'The service could not be saved',
      () => setEditing(null),
    );
  };

  return (
    <Card>
      <CardHeader
        title="Your services and prices"
        description="What you offer and what it costs: the bot quotes these prices exactly. Leave the price empty when you set it after a look at the job."
        actions={
          services ? (
            <div className="flex gap-2 whitespace-nowrap">
              {services.length > 0 && (
                <Button size="sm" variant="secondary" onClick={exportCsv}>
                  Export CSV
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setImporting(true)}>
                Import CSV
              </Button>
              {services.length < MAX_CHAT_SIMPLE_SERVICES && (
                <Button size="sm" onClick={() => open(null, EMPTY_SIMPLE_SERVICE)}>
                  Add
                </Button>
              )}
            </div>
          ) : undefined
        }
      />
      {notice && (
        <p className="mt-3 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          {notice}
          <button onClick={() => setNotice(null)} className="ml-2 text-green-700 hover:text-green-900" aria-label="Close">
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
            `Imported: ${result.created} new, ${result.updated} changed${result.removed > 0 ? `, ${result.removed} removed` : ''}. The bot quotes them at once.`,
          );
          setReload((n) => n + 1);
          onChanged();
        }}
      />
      {!services ? (
        <p className="mt-4 text-sm text-gray-500">Loading…</p>
      ) : services.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">None yet. Without them the bot cannot say what anything costs.</p>
      ) : (
        <table className="mt-4 min-w-full divide-y divide-gray-200 text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500">
              <th className="py-2 pr-4">Service</th>
              <th className="py-2 pr-4 text-right">Price</th>
              <th className="py-2 pr-4">Time</th>
              <th className="py-2"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          {byCategory(services).map((group) => (
          <tbody key={group.category ?? ''} className="divide-y divide-gray-100">
            {services.some((service) => service.category) && (
              <tr>
                <th colSpan={4} className="bg-gray-50 px-2 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
                  {group.category ?? 'Other'}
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
                <td className="py-2 pr-4 text-right tabular-nums whitespace-nowrap">{simplePriceText(service)}</td>
                <td className="py-2 pr-4 text-gray-600">{service.duration ?? '—'}</td>
                <td className="py-2">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => open(service.id, toSimpleServiceForm(service))}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Remove “${service.name}”? The bot stops quoting it at once.`)) {
                          run((token) => chatApi.deleteSimpleService(token, service.id), 'The service could not be removed');
                        }
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          ))}
        </table>
      )}

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'Edit service' : 'Add a service'} size="lg">
        {editing && (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Service</span>
              <input
                className={inputClass}
                value={editing.form.name}
                maxLength={100}
                placeholder="Däckbyte"
                onChange={(e) => set('name', e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Category</span>
              <input
                className={inputClass}
                value={editing.form.category}
                maxLength={60}
                list="chat-service-categories"
                placeholder="Däck"
                onChange={(e) => set('category', e.target.value)}
              />
              <datalist id="chat-service-categories">
                {[...new Set((services ?? []).map((service) => service.category).filter((category): category is string => !!category))].map(
                  (category) => (
                    <option key={category} value={category} />
                  ),
                )}
              </datalist>
              <span className="mt-1 block text-xs text-gray-500">Optional. Groups your list, and the bot can name what you do for each.</span>
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block">
                <span className="text-sm font-medium text-gray-700">Price</span>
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
                  {priceError ?? 'In your shop’s currency. Empty: after a look at the job.'}
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-gray-700">To (a range)</span>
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
                <span className="mt-1 block text-xs text-gray-500">Optional: 500 to 900 is shown as 500–900.</span>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-gray-700">Time</span>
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
              <span className="text-sm text-gray-700">The price is a starting price (“from”)</span>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">About it</span>
              <textarea
                className={inputClass}
                rows={3}
                value={editing.form.description}
                maxLength={1000}
                placeholder="What is included, what the customer should know"
                onChange={(e) => set('description', e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Page on your website</span>
              <input
                type="url"
                className={inputClass}
                value={editing.form.link}
                maxLength={500}
                placeholder="https://www.example.se/tjanster/dackbyte"
                onChange={(e) => set('link', e.target.value)}
              />
              <span className="mt-1 block text-xs text-gray-500">Optional (https). The bot gives it with its answer.</span>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Booking link</span>
              <input
                type="url"
                className={inputClass}
                value={editing.form.bookingLink}
                maxLength={500}
                placeholder="https://boka.example.se/dackbyte"
                onChange={(e) => set('bookingLink', e.target.value)}
              />
              <span className="mt-1 block text-xs text-gray-500">
                Optional (https): where to book this service, e.g. its page in your booking system. Without one the bot gives the booking link
                on your business profile, or takes a booking request.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !editing.form.name.trim()}>
                Save
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
