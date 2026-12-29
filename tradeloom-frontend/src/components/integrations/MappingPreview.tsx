'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { mappingSetApi, ApiError } from '@/lib/api';
import type { FieldDefinitionResponse, MappingPreviewResponse } from '@/lib/api';
import type { SyncableResourceType } from '@tradeloom/contracts';
import type { LocalFieldMapping } from './FieldMappingRow';

interface MappingPreviewProps {
  connectionId: string;
  resourceType: SyncableResourceType;
  nodeTypeFilter: string[];
  /** The form's rows, saved or not (removed ones are left out) */
  fieldMappings: LocalFieldMapping[];
  targetFields: FieldDefinitionResponse[];
}

// The value as the store receives it; empty values say what they do (their words passed in)
const formatValue = (value: unknown, empty: { field: string; list: string }): string => {
  if (value === '' || value == null) return empty.field;
  if (Array.isArray(value) && value.length === 0) return empty.list;
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
};

/**
 * The values a sync would send for one real record, from the rows as they are in the
 * form: built and transformed like a sync, nothing written. Run on request.
 */
export function MappingPreview({
  connectionId,
  resourceType,
  nodeTypeFilter,
  fieldMappings,
  targetFields,
}: MappingPreviewProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrationMappings.preview');
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<MappingPreviewResponse | null>(null);
  const [shown, setShown] = useState<{ skip: number; rowsKey: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = fieldMappings
    .filter((fm) => !fm.isDeleted)
    .map(({ internalField, externalField, transformer, config, enabled }) => ({
      internalField,
      externalField,
      transformer,
      config,
      enabled,
    }));
  const rowsKey = JSON.stringify([rows, nodeTypeFilter]);
  const isStale = !!shown && shown.rowsKey !== rowsKey;

  const run = async (skip: number) => {
    const token = getToken();
    if (!token) return;
    setIsLoading(true);
    setError(null);
    try {
      setResult(
        await mappingSetApi.preview(token, {
          connectionId,
          resourceType,
          nodeTypeFilter,
          search: search.trim() || undefined,
          skip,
          fieldMappings: rows,
        }),
      );
      setShown({ skip, rowsKey });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('failed'));
    } finally {
      setIsLoading(false);
    }
  };

  const label = (key: string) => targetFields.find((f) => f.key === key)?.label ?? key;
  const skip = shown?.skip ?? 0;

  return (
    <div className="mt-6 rounded-lg border border-gray-200">
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-3 py-2">
        <h4 className="mr-auto text-sm font-semibold uppercase tracking-wide text-gray-900">{t('title')}</h4>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(0);
          }}
        >
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search')}
            aria-label={t('searchLabel')}
            className="w-56 rounded-lg border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={!connectionId || rows.length === 0 || isLoading}
            className="rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isLoading ? t('loading') : shown ? t('again') : t('run')}
          </button>
        </form>
      </div>

      <div className="px-3 py-2 text-sm">
        {!connectionId && <p className="text-gray-500">{t('chooseConnection')}</p>}
        {error && <p className="text-red-600">{error}</p>}
        {connectionId && !result && !error && (
          <p className="text-gray-500">{t('intro')}</p>
        )}
        {result && !result.record && <p className="text-gray-500">{t('noRecord')}</p>}
        {result?.record && (
          <>
            <div className="mb-2 flex items-center gap-2">
              <span className="text-gray-600">
                {t.rich('record', {
                  name: result.record.name,
                  strong: (chunks) => <span className="font-medium text-gray-900">{chunks}</span>,
                })}
              </span>
              {isStale && <span className="text-xs text-amber-700">{t('stale')}</span>}
              <span className="ml-auto flex gap-1">
                <button
                  type="button"
                  disabled={skip === 0 || isLoading}
                  onClick={() => void run(skip - 1)}
                  className="rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:text-gray-300"
                >
                  {t('previous')}
                </button>
                <button
                  type="button"
                  disabled={!result.hasMore || isLoading}
                  onClick={() => void run(skip + 1)}
                  className="rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:text-gray-300"
                >
                  {t('next')}
                </button>
              </span>
            </div>
            {result.fields.length === 0 ? (
              <p className="text-gray-500">{t('noRows')}</p>
            ) : (
              <table className="w-full table-fixed text-left">
                <thead>
                  <tr className="text-xs uppercase tracking-wider text-gray-500">
                    <th className="w-1/3 py-1 font-medium">{t('target')}</th>
                    <th className="py-1 font-medium">{t('value')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {result.fields.map((field, index) => (
                    <tr key={`${field.externalField}-${index}`} className="align-top">
                      <td className="py-1.5 pr-3">
                        <div className="text-gray-900">{label(field.externalField)}</div>
                        <div className="truncate text-xs text-gray-500">← {field.internalField}</div>
                      </td>
                      <td className="min-w-0 py-1.5">
                        <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words font-sans text-gray-700">
                          {formatValue(field.value, { field: t('empty'), list: t('emptyList') })}
                        </pre>
                        {field.error && <p className="mt-0.5 text-xs text-red-600">{field.error}</p>}
                        {field.note && <p className="mt-0.5 text-xs text-amber-700">{field.note}</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    </div>
  );
}
