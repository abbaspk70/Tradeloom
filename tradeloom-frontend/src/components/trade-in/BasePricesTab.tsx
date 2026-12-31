'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { BULK_IMPORT_TRADE_IN_PRICES_MAX } from '@tradeloom/contracts';
import { businessProfileApi, entityAttributeApi, entityAttributeValueApi, tradeInApi } from '@/lib/api';
import { downloadCSV } from '@/lib/csv';
import { Button, Card } from '@/components/legacy';
import { EntityPicker } from '@/components/entities/EntityPicker';
import { parseTradeInPricesCSV, tradeInPricesToCSV } from './trade-in-csv';
import { useCsvErrorText } from '@/components/import-export/csv-error-text';
import type { ImportRowError } from '@tradeloom/contracts';
import type { EntityAttribute, TradeInEntityRef } from '@/types';
import { importErrorText } from '@/lib/api/error-text';

interface BasePricesTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

// Typed prices per storage value id ('' = the one price of a device without sizes)
type PriceInputs = Record<string, string>;
const NO_SIZE = '';
type Size = { id: string; label: string };

/** Base prices: one device at a time, or every device through a CSV file. */
export function BasePricesTab({ getToken, onError }: BasePricesTabProps) {
  const t = useTranslations('tradeIn.prices');
  const tc = useTranslations('common');
  const csvErrorText = useCsvErrorText();
  const [storage, setStorage] = useState<EntityAttribute | null>(null);
  const [isLoadingStorage, setIsLoadingStorage] = useState(true);
  const [entity, setEntity] = useState<TradeInEntityRef | null>(null);
  const [inputs, setInputs] = useState<PriceInputs | null>(null);
  // The storage sizes assigned to the chosen device, in the attribute's order: none = one price
  const [sizes, setSizes] = useState<Size[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<ImportRowError[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  // The attribute marked for trade-in: its values are the sizes priced
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    entityAttributeApi
      .getAll(token)
      .then((attributes) => {
        if (!cancelled) setStorage(attributes.find((a) => a.isTradeinKey) ?? null);
      })
      .catch((err: unknown) => onError(message(err, t('attributesFailed'))))
      .finally(() => setIsLoadingStorage(false));
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, t]);

  const choose = async (picked: TradeInEntityRef | null) => {
    setEntity(picked);
    setInputs(null);
    setNotice(null);
    const token = getToken();
    if (!picked || !token) return;
    try {
      const [page, links] = await Promise.all([
        tradeInApi.getPrices(token, { entityId: picked.id, limit: 100 }),
        storage ? entityAttributeValueApi.getAll(token, picked.id) : Promise.resolve([]),
      ]);
      const assigned = new Set(links.map((link) => link.attributeValueId));
      setSizes((storage?.values ?? []).filter((value) => assigned.has(value.id)));
      const loaded: PriceInputs = {};
      for (const row of page.data) loaded[row.attributeValue?.id ?? NO_SIZE] = String(row.price);
      setInputs(loaded);
    } catch (err) {
      onError(message(err, t('loadFailed')));
    }
  };

  const save = async () => {
    const token = getToken();
    if (!token || !entity || !inputs) return;
    const keys = sizes.length ? sizes.map((size) => size.id) : [NO_SIZE];
    const prices = [];
    for (const key of keys) {
      const text = (inputs[key] ?? '').trim();
      if (!text) continue;
      const price = Number(text.replace(/\s/g, '').replace(',', '.'));
      if (!Number.isFinite(price) || price < 0) {
        onError(t('notPrice', { text }));
        return;
      }
      prices.push({ attributeValueId: key || null, price });
    }
    try {
      setBusy('save');
      await tradeInApi.savePrices(token, entity.id, { prices });
      setNotice(t('saved', { count: prices.length, device: entity.name }));
    } catch (err) {
      onError(message(err, t('saveFailed')));
    } finally {
      setBusy(null);
    }
  };

  const exportCSV = async () => {
    const token = getToken();
    if (!token) return;
    try {
      setBusy('export');
      const [prices, separator] = await Promise.all([tradeInApi.getAllPrices(token), businessProfileApi.csvSeparator(token)]);
      downloadCSV(tradeInPricesToCSV(prices, separator), 'trade-in-prices.csv');
    } catch (err) {
      onError(message(err, t('exportFailed')));
    } finally {
      setBusy(null);
    }
  };

  const importCSV = async (file: File) => {
    const token = getToken();
    if (!token) return;
    setImportErrors([]);
    setNotice(null);
    try {
      setBusy('import');
      const { rows, lineOf } = parseTradeInPricesCSV(await file.text());
      let saved = 0;
      let removed = 0;
      const errors: ImportRowError[] = [];
      // Sent in chunks, in file order, so a later row sees an earlier one
      for (let start = 0; start < rows.length; start += BULK_IMPORT_TRADE_IN_PRICES_MAX) {
        const result = await tradeInApi.importPrices(token, rows.slice(start, start + BULK_IMPORT_TRADE_IN_PRICES_MAX));
        saved += result.saved;
        removed += result.removed;
        errors.push(...result.errors.map(({ row, error }) => ({ row: lineOf[start + row - 1], error })));
      }
      setImportErrors(errors);
      setNotice(t('imported', { saved, removed, errors: errors.length }));
      if (entity) await choose(entity);
    } catch (err) {
      onError(csvErrorText(err, t('importFailed')));
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-600">
            {isLoadingStorage
              ? tc('loading')
              : storage
                ? t.rich('withAttribute', { name: storage.name, strong: (chunks) => <strong>{chunks}</strong> })
                : t('withoutAttribute')}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={exportCSV} disabled={busy !== null}>
              {busy === 'export' ? t('exporting') : t('export')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
              {busy === 'import' ? t('importing') : t('import')}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && importCSV(e.target.files[0])}
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          {t.rich('csvHint', { code: (chunks) => <code>{chunks}</code> })}
        </p>
      </Card>

      {notice && <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm">{notice}</div>}
      {importErrors.length > 0 && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm max-h-60 overflow-auto">
          {importErrors.map((e) => (
            <div key={`${e.row}-${e.error}`}>{t('rowError', { row: e.row, error: importErrorText(e.error) })}</div>
          ))}
        </div>
      )}

      <Card>
        <div className="space-y-4">
          <div className="max-w-md">
            <label htmlFor="base-prices-device" className="block text-sm font-medium text-gray-700 mb-1">{t('device')}</label>
            <EntityPicker id="base-prices-device"
              value={entity?.id ?? ''}
              onChange={(picked) => choose(picked && { id: picked.id, name: picked.name, slug: picked.slug })}
              placeholder={t('chooseDevice')}
            />
          </div>

          {entity && inputs && (
            <div className="space-y-3">
              {storage && sizes.length === 0 && (
                <p className="text-sm text-gray-600">
                  {t('noValues', { device: entity.name, attribute: storage.name })}
                </p>
              )}
              <table className="text-sm">
                <tbody>
                  {(sizes.length ? sizes : [{ id: NO_SIZE, label: t('price') }]).map((value) => (
                    <tr key={value.id}>
                      <td className="pr-4 py-1 text-gray-700">{value.label}</td>
                      <td className="py-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={inputs[value.id] ?? ''}
                          onChange={(e) => setInputs({ ...inputs, [value.id]: e.target.value })}
                          placeholder={t('noOffer')}
                          className="w-32 px-2 py-1 border border-gray-300 rounded"
                          aria-label={t('priceFor', { size: value.label })}
                        />{' '}
                        kr
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-gray-500">{t('perfectCondition')}</p>
              <Button onClick={save} disabled={busy !== null}>{busy === 'save' ? t('saving') : t('save')}</Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
