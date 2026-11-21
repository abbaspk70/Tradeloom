'use client';

import { useState } from 'react';
import { Button } from '@/components/ui';
import { ColumnSelector } from './ColumnSelector';
import type { ColumnDef, ImportExportDrawerProps } from './types';
import { pluralLabel } from './labels';

interface ExportTabProps {
  domainLabel: string;
  exportColumns: ColumnDef[];
  onExport: ImportExportDrawerProps['onExport'];
  getToken: () => string | null;
  preSelectedIds?: Set<string>;
  preSelectedCount?: number;
  preSelectedLabel?: string;
}

/** Export scope (all or the parent's selection), columns, and the download. */
export function ExportTab({ domainLabel, exportColumns, onExport, getToken, preSelectedIds, preSelectedCount, preSelectedLabel }: ExportTabProps) {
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
      setExportError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const rowCount = scope === 'selected' ? selectionSize : null;

  return (
    <div className="space-y-5">
      {/* Row scope */}
      <div>
        <p className="text-sm font-medium text-gray-700 mb-2">Rows to export</p>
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
            <span className="text-sm text-gray-700">All {pluralLabel(domainLabel.toLowerCase())}</span>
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
                {preSelectedLabel ?? 'Selected only'}{' '}
                <span className="text-xs text-blue-600 font-medium">
                  ({selectionSize.toLocaleString()})
                </span>
              </span>
            </label>
          )}
          {!hasSelection && !preSelectedLabel && (
            <p className="text-xs text-gray-400 pl-5">
              To export specific items, close this drawer, use the <strong>Select</strong> button in the tree panel to check items, then click <strong>Export</strong>.
            </p>
          )}
          {!hasSelection && preSelectedLabel && (
            <p className="text-xs text-gray-400 pl-5">
              Apply filters to export a subset of {pluralLabel(domainLabel.toLowerCase())}.
            </p>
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
          disabled={selectedColumns.size === 0 || isExporting}
          isLoading={isExporting}
          className="w-full justify-center"
        >
          <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Download CSV
          {rowCount != null && ` (${rowCount} row${rowCount !== 1 ? 's' : ''})`}
          {selectedColumns.size > 0 && `, ${selectedColumns.size} column${selectedColumns.size !== 1 ? 's' : ''}`}
        </Button>
      </div>
    </div>
  );
}
