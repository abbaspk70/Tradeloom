'use client';

import React, { useState, useRef, useCallback } from 'react';
import { Button } from '@/components/ui';
import { parseCSVLine, normalizeHeader, generateCSV, downloadCSV } from '@/lib/csv';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ColumnDef {
  /** Canonical field key used in parsed rows, e.g. 'name', 'parentName', 'attr:color'. */
  key: string;
  /** Human-readable label shown in the UI. */
  label: string;
  /** Import: marks this column as required; export: column is always included and locked. */
  required?: boolean;
  /**
   * Additional header aliases accepted during CSV import (beyond key and label).
   * All values are normalized (lowercase, no spaces/underscores) before matching.
   */
  aliases?: string[];
  /** Grouping label for the export column selector, e.g. 'Basic', 'SEO', 'Attributes'. */
  group?: string;
  /** Whether this column should be pre-checked in the export column selector. Defaults to true. */
  defaultSelected?: boolean;
}

export interface ImportResult {
  created: number;
  updated: number;
  errors: Array<{ row?: number; error: string } | string>;
}

export interface ImportExportDrawerProps {
  isOpen: boolean;
  /** Which tab to show when the drawer opens. Defaults to 'import'. */
  defaultTab?: 'import' | 'export';
  onClose: () => void;
  onImportSuccess: () => void;
  getToken: () => string | null;
  /** Singular domain label, e.g. 'Entity', 'Node', 'Service'. */
  domainLabel: string;

  // ---- Import ----
  /** Column definitions used for header matching and validation. */
  importColumns: ColumnDef[];
  /** Example rows for the template CSV download. */
  templateRows: Record<string, string>[];
  /**
   * Domain-specific import handler. Receives raw parsed rows (canonical keys)
   * and returns the import result. Should call the relevant bulk-import API.
   */
  onImport: (token: string, rows: Record<string, string>[]) => Promise<ImportResult>;
  /**
   * Optional extra content shown below the import result (e.g. a background
   * processing notice). Receives the parsed rows for inspection.
   */
  importResultExtra?: (parsedRows: Record<string, string>[]) => React.ReactNode;

  // ---- Export ----
  /** Full list of columns available for export. */
  exportColumns: ColumnDef[];
  /**
   * Domain-specific export handler. Receives selected column keys and scope.
   * Should generate and download the CSV file.
   */
  onExport: (
    token: string,
    selectedColumnKeys: string[],
    scope: 'all' | 'selected',
  ) => Promise<void>;
  /**
   * IDs of items currently selected in the parent page's tree/list.
   * When provided and non-empty, enables the "Selected only" scope option.
   */
  preSelectedIds?: Set<string>;
  /** Size of the pre-selection when the rows are not all loaded (server-paginated lists). */
  preSelectedCount?: number;
  /** Override label for the "Selected only" radio option. E.g. "Filtered results". */
  preSelectedLabel?: string;
}

// ---------------------------------------------------------------------------
// CSV Parsing
// ---------------------------------------------------------------------------

function parseCSVFile(
  text: string,
  importColumns: ColumnDef[],
): Record<string, string>[] {
  const lines = text.split('\n').filter(line => line.trim());
  if (lines.length < 2) return [];

  const rawHeaders = parseCSVLine(lines[0]).map(h => h.trim());
  const normalizedHeaders = rawHeaders.map(h => normalizeHeader(h));

  // Map canonical column key → CSV column index
  const columnIndexMap = new Map<string, number>();
  for (const col of importColumns) {
    const allAliases = [col.key, col.label, ...(col.aliases ?? [])].map(a =>
      normalizeHeader(a),
    );
    const idx = normalizedHeaders.findIndex(h => allAliases.includes(h));
    if (idx !== -1) {
      columnIndexMap.set(col.key, idx);
    }
  }

  // Validate required columns are present in the header
  const missingRequired = importColumns.filter(
    col => col.required && !columnIndexMap.has(col.key),
  );
  if (missingRequired.length > 0) {
    throw new Error(
      `Missing required column(s): ${missingRequired.map(c => `"${c.label}"`).join(', ')}`,
    );
  }

  // Discover dynamic attr: columns (e.g. 'attr:color', 'attr:storage')
  const attrColumns: Array<{ key: string; index: number }> = [];
  rawHeaders.forEach((h, idx) => {
    if (normalizeHeader(h).startsWith('attr:')) {
      attrColumns.push({ key: h.trim(), index: idx });
    }
  });

  // Determine which column to use for blank-row detection (first required column)
  const firstRequiredKey = importColumns.find(c => c.required)?.key;
  const firstRequiredIndex = firstRequiredKey ? columnIndexMap.get(firstRequiredKey) : undefined;

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);

    // Skip blank rows (empty first-required-column value)
    if (firstRequiredIndex !== undefined && !values[firstRequiredIndex]?.trim()) {
      continue;
    }

    const row: Record<string, string> = {};
    for (const [key, idx] of columnIndexMap) {
      const val = values[idx]?.trim() ?? '';
      if (val) row[key] = val;
    }
    for (const attrCol of attrColumns) {
      const val = values[attrCol.index]?.trim() ?? '';
      if (val) row[attrCol.key] = val;
    }

    if (Object.keys(row).length > 0) {
      rows.push(row);
    }
  }

  return rows;
}

// ---------------------------------------------------------------------------
// Column Selector (Export Tab sub-component)
// ---------------------------------------------------------------------------

interface ColumnSelectorProps {
  columns: ColumnDef[];
  selected: Set<string>;
  onChange: (selected: Set<string>) => void;
}

function ColumnSelector({ columns, selected, onChange }: ColumnSelectorProps) {
  // Group columns by their group property
  const groups = new Map<string, ColumnDef[]>();
  for (const col of columns) {
    const g = col.group ?? 'Fields';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(col);
  }

  const toggle = (key: string, required?: boolean) => {
    if (required) return; // locked
    const next = new Set(selected);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onChange(next);
  };

  const selectAll = () => onChange(new Set(columns.map(c => c.key)));
  const deselectAll = () =>
    onChange(new Set(columns.filter(c => c.required).map(c => c.key)));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-700">Columns to include</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={selectAll}
            className="text-xs text-blue-600 hover:text-blue-800 underline"
          >
            Select all
          </button>
          <button
            type="button"
            onClick={deselectAll}
            className="text-xs text-blue-600 hover:text-blue-800 underline"
          >
            Deselect all
          </button>
        </div>
      </div>

      {Array.from(groups.entries()).map(([groupName, cols]) => (
        <div key={groupName}>
          {groups.size > 1 && (
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              {groupName}
            </p>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            {cols.map(col => (
              <label
                key={col.key}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-sm select-none ${
                  col.required
                    ? 'bg-gray-50 border-gray-200 text-gray-500 cursor-not-allowed'
                    : 'border-gray-200 hover:bg-gray-50 cursor-pointer'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selected.has(col.key)}
                  disabled={col.required}
                  onChange={() => toggle(col.key, col.required)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                />
                <span className={col.required ? 'text-gray-400' : 'text-gray-700'}>
                  {col.label}
                  {col.required && (
                    <span className="ml-1 text-xs text-gray-400">(required)</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Import Tab
// ---------------------------------------------------------------------------

interface ImportTabProps {
  domainLabel: string;
  importColumns: ColumnDef[];
  templateRows: Record<string, string>[];
  onImport: ImportExportDrawerProps['onImport'];
  onImportSuccess: () => void;
  getToken: () => string | null;
  importResultExtra?: ImportExportDrawerProps['importResultExtra'];
}

function ImportTab({
  domainLabel,
  importColumns,
  templateRows,
  onImport,
  onImportSuccess,
  getToken,
  importResultExtra,
}: ImportTabProps) {
  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);
  const [parseError, setParseError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [importError, setImportError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = useCallback(
    (f: File) => {
      setFile(f);
      setParseError('');
      setImportError('');
      setResult(null);
      const reader = new FileReader();
      reader.onload = e => {
        try {
          const text = e.target?.result as string;
          setParsedRows(parseCSVFile(text, importColumns));
        } catch (err: unknown) {
          setParseError(err instanceof Error ? err.message : 'Failed to parse CSV');
          setParsedRows([]);
        }
      };
      reader.readAsText(f);
    },
    [importColumns],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) processFile(f);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f && (f.type === 'text/csv' || f.name.endsWith('.csv'))) {
      processFile(f);
    } else {
      setParseError('Please drop a CSV file (.csv)');
    }
  };

  const handleImport = async () => {
    const token = getToken();
    if (!token || parsedRows.length === 0) return;
    setIsLoading(true);
    setImportError('');
    setResult(null);
    try {
      const res = await onImport(token, parsedRows);
      setResult(res);
      if (res.created > 0 || res.updated > 0) {
        onImportSuccess();
      }
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : `Failed to import ${domainLabel.toLowerCase()}s`);
    } finally {
      setIsLoading(false);
    }
  };

  const downloadTemplate = () => {
    const headers = importColumns.map(c => c.label);
    const rows = templateRows.map(row =>
      importColumns.map(c => row[c.key] ?? ''),
    );
    const csv = generateCSV(headers, rows);
    downloadCSV(csv, `${domainLabel.toLowerCase()}s-template.csv`);
  };

  // Collect all keys present in parsed rows for the preview table header
  const previewKeys = (() => {
    if (parsedRows.length === 0) return [];
    const allKeys = new Set<string>();
    parsedRows.forEach(row => Object.keys(row).forEach(k => allKeys.add(k)));
    // Order: known columns first, then attr: columns
    const knownKeys = importColumns.map(c => c.key).filter(k => allKeys.has(k));
    const attrKeys = Array.from(allKeys).filter(k => k.startsWith('attr:'));
    return [...knownKeys, ...attrKeys];
  })();

  const getColumnLabel = (key: string): string => {
    const col = importColumns.find(c => c.key === key);
    if (col) return col.label;
    if (key.startsWith('attr:')) return key.substring(5);
    return key;
  };

  const normalizeErrors = (errors: ImportResult['errors']): string[] =>
    errors.map(e => (typeof e === 'string' ? e : e.row != null ? `Row ${e.row}: ${e.error}` : e.error));

  return (
    <div className="space-y-4">
      {/* Format guide */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h4 className="text-sm font-semibold text-blue-900 mb-2">CSV Format</h4>
        <div className="text-sm text-blue-700 grid grid-cols-2 gap-x-6 gap-y-0.5">
          {importColumns.map(col => (
            <div key={col.key}>
              <strong>{col.label}</strong>
              {col.required ? ' (required)' : ' (optional)'}
            </div>
          ))}
        </div>
        <p className="text-sm text-blue-600 mt-2 italic">
          If a {domainLabel.toLowerCase()} with the same slug already exists it will be updated.
        </p>
        <button
          type="button"
          onClick={downloadTemplate}
          className="mt-2 text-sm text-blue-600 hover:text-blue-800 underline"
        >
          Download template CSV
        </button>
      </div>

      {/* Upload zone */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Select CSV File
        </label>
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={e => { e.preventDefault(); setIsDragOver(false); }}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
            isDragOver
              ? 'border-blue-400 bg-blue-50'
              : 'border-gray-300 hover:border-blue-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <svg className="mx-auto h-9 w-9 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <p className="mt-2 text-sm text-gray-600">
            {file ? (
              <span className="font-medium text-blue-600">{file.name}</span>
            ) : (
              <><span className="font-medium text-blue-600">Click to upload</span> or drag and drop</>
            )}
          </p>
          <p className="text-xs text-gray-400 mt-1">CSV files only</p>
        </div>
      </div>

      {/* Parse error */}
      {parseError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {parseError}
        </div>
      )}

      {/* Preview */}
      {parsedRows.length > 0 && !result && (
        <div>
          <h4 className="text-sm font-medium text-gray-700 mb-2">
            Preview — {parsedRows.length} {domainLabel.toLowerCase()}{parsedRows.length !== 1 ? 's' : ''}
            {previewKeys.some(k => k.startsWith('attr:')) &&
              `, ${previewKeys.filter(k => k.startsWith('attr:')).length} attribute(s)`}
          </h4>
          <div className="max-h-48 overflow-x-auto overflow-y-auto border border-gray-200 rounded-lg">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">#</th>
                  {previewKeys.slice(0, 6).map(key => (
                    <th key={key} className={`px-3 py-2 text-left text-xs font-medium ${key.startsWith('attr:') ? 'text-blue-600' : 'text-gray-500'}`}>
                      {getColumnLabel(key)}
                    </th>
                  ))}
                  {previewKeys.length > 6 && (
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-400">
                      +{previewKeys.length - 6} more
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {parsedRows.slice(0, 10).map((row, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 text-sm text-gray-400">{i + 1}</td>
                    {previewKeys.slice(0, 6).map(key => (
                      <td key={key} className={`px-3 py-2 text-sm ${key.startsWith('attr:') ? 'text-blue-700' : 'text-gray-700'}`}>
                        {row[key] || <span className="text-gray-300">—</span>}
                      </td>
                    ))}
                    {previewKeys.length > 6 && <td />}
                  </tr>
                ))}
              </tbody>
            </table>
            {parsedRows.length > 10 && (
              <p className="px-3 py-2 text-sm text-gray-400 text-center bg-gray-50">
                ... and {parsedRows.length - 10} more
              </p>
            )}
          </div>
        </div>
      )}

      {/* Import error */}
      {importError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {importError}
        </div>
      )}

      {/* Result */}
      {result && (
        <div className="space-y-3">
          <div className={`px-4 py-3 rounded-lg text-sm ${
            result.errors.length === 0
              ? 'bg-green-50 border border-green-200 text-green-700'
              : 'bg-yellow-50 border border-yellow-200 text-yellow-700'
          }`}>
            <p className="font-medium">
              {result.created > 0 && `${result.created} created`}
              {result.created > 0 && result.updated > 0 && ', '}
              {result.updated > 0 && `${result.updated} updated`}
              {result.created === 0 && result.updated === 0 && 'No changes made'}
              {result.errors.length > 0 && `, ${result.errors.length} failed`}
            </p>
          </div>
          {importResultExtra?.(parsedRows)}
          {result.errors.length > 0 && (
            <div className="max-h-32 overflow-y-auto">
              <h5 className="text-sm font-medium text-red-700 mb-1">Errors:</h5>
              <ul className="text-sm text-red-600 space-y-1">
                {normalizeErrors(result.errors).map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
        {!result ? (
          <Button
            onClick={handleImport}
            disabled={parsedRows.length === 0 || isLoading}
            isLoading={isLoading}
          >
            Import {parsedRows.length > 0 ? `${parsedRows.length} ${domainLabel}${parsedRows.length !== 1 ? 's' : ''}` : ''}
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={() => {
              setFile(null);
              setParsedRows([]);
              setResult(null);
              setParseError('');
              setImportError('');
            }}
          >
            Import another file
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Export Tab
// ---------------------------------------------------------------------------

interface ExportTabProps {
  domainLabel: string;
  exportColumns: ColumnDef[];
  onExport: ImportExportDrawerProps['onExport'];
  getToken: () => string | null;
  preSelectedIds?: Set<string>;
  preSelectedCount?: number;
  preSelectedLabel?: string;
}

function ExportTab({ domainLabel, exportColumns, onExport, getToken, preSelectedIds, preSelectedCount, preSelectedLabel }: ExportTabProps) {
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
            <span className="text-sm text-gray-700">All {domainLabel.toLowerCase()}s</span>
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
              Apply filters to export a subset of {domainLabel.toLowerCase()}s.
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

// ---------------------------------------------------------------------------
// Main Drawer
// ---------------------------------------------------------------------------

export function ImportExportDrawer({
  isOpen,
  defaultTab = 'import',
  onClose,
  onImportSuccess,
  getToken,
  domainLabel,
  importColumns,
  templateRows,
  onImport,
  importResultExtra,
  exportColumns,
  onExport,
  preSelectedIds,
  preSelectedCount,
  preSelectedLabel,
}: ImportExportDrawerProps) {
  const [activeTab, setActiveTab] = useState<'import' | 'export'>(defaultTab);

  // Open on the tab the caller asked for (Import vs Export button)
  const openKey = isOpen ? defaultTab : null;
  const [lastOpenKey, setLastOpenKey] = useState(openKey);
  if (openKey !== lastOpenKey) {
    setLastOpenKey(openKey);
    if (openKey) setActiveTab(openKey);
  }

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-gray-500 bg-opacity-50 transition-opacity"
        onClick={onClose}
      />

      {/* Drawer panel */}
      <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                activeTab === 'import'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Import
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                activeTab === 'export'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Export
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {activeTab === 'import' ? (
            <ImportTab
              key="import"
              domainLabel={domainLabel}
              importColumns={importColumns}
              templateRows={templateRows}
              onImport={onImport}
              onImportSuccess={onImportSuccess}
              getToken={getToken}
              importResultExtra={importResultExtra}
            />
          ) : (
            <ExportTab
              key="export"
              domainLabel={domainLabel}
              exportColumns={exportColumns}
              onExport={onExport}
              getToken={getToken}
              preSelectedIds={preSelectedIds}
              preSelectedCount={preSelectedCount}
              preSelectedLabel={preSelectedLabel}
            />
          )}
        </div>
      </div>
    </>
  );
}
