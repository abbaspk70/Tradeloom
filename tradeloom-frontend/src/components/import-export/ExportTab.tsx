'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/legacy';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { ColumnSelector } from './ColumnSelector';
import type { ColumnDef, ImportExportDrawerProps, ImportExportRecord } from './types';

interface ExportTabProps {
  record: ImportExportRecord;
  exportColumns: ColumnDef[];
  onExport: ImportExportDrawerProps['onExport'];
  getToken: () => string | null;
  preSelectedIds?: Set<string>;
  preSelectedCount?: number;
  filteredSelection?: boolean;
}

/** Export scope (all or the parent's selection), columns, and the download. */
export function ExportTab({ record, exportColumns, onExport, getToken, preSelectedIds, preSelectedCount, filteredSelection }: ExportTabProps) {
  const t = useTranslations('importExport');
  const localeTag = useLocaleTag();
  const selectionSize = preSelectedCount ?? preSelectedIds?.size ?? 0;
  const hasSelection = selectionSize > 0;

  const [chosenScope, setScope] = useState<'all' | 'selected'>(hasSelection ? 'selected' : 'all');
  // Without a selection from the parent, only "all" is possible
  const scope = hasSelection ? chosenScope : 'all';
  const [selectedColumns, setSelectedColumns] = useState<Set<string>>(
    () =>
      new Set(
        exportColumns
          .filter(c => c.defaultSelected !== false)
          .map(c => c.key),
      ),
  );
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const handleExport = async () => {
    const token = getToken();
    if (!token) return;
    setIsExporting(true);
    setExportError('');
    try {
      await onExport(token, Array.from(selectedColumns), scope);
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : t('exportFailed'));
    } finally {
      setIsExporting(false);
    }
  };

  const rowCount = scope === 'selected' ? selectionSize : null;
  const columns = selectedColumns.size;

  return (
    <div className="space-y-5">
      {/* Row scope */}
      <div>
        <p className="text-sm font-medium text-gray-700 mb-2">{t('rowsToExport')}</p>
        <div className="space-y-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="exportScope"
              value="all"
              checked={scope === 'all'}
              onChange={() => setScope('all')}
              className="text-blue-600 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-700">{t(`records.${record}.all`)}</span>
          </label>
          {hasSelection && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="exportScope"
                value="selected"
                checked={scope === 'selected'}
                onChange={() => setScope('selected')}
                className="text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">
                {filteredSelection ? t('filtered') : t('selectedOnly')}{' '}
                <span className="text-xs text-blue-600 font-medium">
                  ({selectionSize.toLocaleString(localeTag)})
                </span>
              </span>
            </label>
          )}
          {!hasSelection && !filteredSelection && (
            <p className="text-xs text-gray-500 pl-5">
              {t.rich('selectHint', { strong: (chunks) => <strong>{chunks}</strong> })}
            </p>
          )}
          {!hasSelection && filteredSelection && (
            <p className="text-xs text-gray-500 pl-5">{t('filterHint')}</p>
          )}
        </div>
      </div>

      {/* Column selection */}
      <ColumnSelector
        columns={exportColumns}
        selected={selectedColumns}
        onChange={setSelectedColumns}
      />

      {/* Export error */}
      {exportError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {exportError}
        </div>
      )}

      {/* Actions */}
      <div className="pt-4 border-t border-gray-200">
        <Button
          onClick={handleExport}
          disabled={columns === 0 || isExporting}
          isLoading={isExporting}
          className="w-full justify-center"
        >
          <svg aria-hidden="true" className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          {columns === 0
            ? t('download')
            : rowCount != null
              ? t('downloadRowsColumns', { rows: rowCount, columns })
              : t('downloadColumns', { columns })}
        </Button>
      </div>
    </div>
  );
}
