'use client';

import { useEffect, useRef, useState } from 'react';
import { BULK_IMPORT_TRADE_IN_PRICES_MAX } from '@tradeloom/contracts';
import { businessProfileApi, entityAttributeApi, entityAttributeValueApi, tradeInApi } from '@/lib/api';
import { downloadCSV } from '@/lib/csv';
import { Button, Card } from '@/components/ui';
import { EntityPicker } from '@/components/entities/EntityPicker';
import { parseTradeInPricesCSV, tradeInPricesToCSV } from './trade-in-csv';
import type { ImportRowError } from '@tradeloom/contracts';
import type { EntityAttribute, TradeInEntityRef } from '@/types';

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
      .catch((err: unknown) => onError(message(err, 'Failed to load the attributes')))
      .finally(() => setIsLoadingStorage(false));
    return () => {
      cancelled = true;
    };
  }, [getToken, onError]);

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
      onError(message(err, 'Failed to load the prices'));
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
        onError(`"${text}" is not a price`);
        return;
      }
      prices.push({ attributeValueId: key || null, price });
    }
    try {
      setBusy('save');
      await tradeInApi.savePrices(token, entity.id, { prices });
      setNotice(`Saved ${prices.length} ${prices.length === 1 ? 'price' : 'prices'} for ${entity.name}`);
    } catch (err) {
      onError(message(err, 'Failed to save the prices'));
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
      onError(message(err, 'Failed to export'));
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
      setNotice(`Import: ${saved} saved, ${removed} removed, ${errors.length} with errors`);
      if (entity) await choose(entity);
    } catch (err) {
      onError(message(err, 'Failed to import'));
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
              ? 'Loading...'
              : storage
                ? <>Prices per value of <strong>{storage.name}</strong> (the trade-in price attribute) assigned to the device (Entities → Attributes); a device without values gets one price.</>
                : <>No trade-in price attribute is marked: devices get one price each. Mark one under Entity Attributes (e.g. storage) to price per value.</>}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={exportCSV} disabled={busy !== null}>
              {busy === 'export' ? 'Exporting...' : 'Export CSV'}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
              {busy === 'import' ? 'Importing...' : 'Import CSV'}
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
          CSV columns: entity_id, entity_slug or entity (name), storage (a value of the trade-in price attribute or its label; empty for one price), price.
          An empty price keeps the saved one, <code>-</code> removes it.
        </p>
      </Card>

      {notice && <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm">{notice}</div>}
      {importErrors.length > 0 && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm max-h-60 overflow-auto">
          {importErrors.map((e) => (
            <div key={`${e.row}-${e.error}`}>Row {e.row}: {e.error}</div>
          ))}
        </div>
      )}

      <Card>
        <div className="space-y-4">
          <div className="max-w-md">
            <label htmlFor="base-prices-device" className="block text-sm font-medium text-gray-700 mb-1">Device</label>
            <EntityPicker id="base-prices-device"
              value={entity?.id ?? ''}
              onChange={(picked) => choose(picked && { id: picked.id, name: picked.name, slug: picked.slug })}
              placeholder="Choose a device..."
            />
          </div>

          {entity && inputs && (
            <div className="space-y-3">
              {storage && sizes.length === 0 && (
                <p className="text-sm text-gray-600">
                  {entity.name} has no {storage.name} values assigned: it gets one price. Assign its values under Entities → Attributes to price per value.
                </p>
              )}
              <table className="text-sm">
                <tbody>
                  {(sizes.length ? sizes : [{ id: NO_SIZE, label: 'Price' }]).map((value) => (
                    <tr key={value.id}>
                      <td className="pr-4 py-1 text-gray-700">{value.label}</td>
                      <td className="py-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={inputs[value.id] ?? ''}
                          onChange={(e) => setInputs({ ...inputs, [value.id]: e.target.value })}
                          placeholder="No offer"
                          className="w-32 px-2 py-1 border border-gray-300 rounded"
                          aria-label={`Price for ${value.label}`}
                        />{' '}
                        kr
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-gray-500">The price for a device in perfect condition. Leave a value empty if you buy none.</p>
              <Button onClick={save} disabled={busy !== null}>{busy === 'save' ? 'Saving...' : 'Save prices'}</Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
