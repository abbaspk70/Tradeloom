'use client';

import React, { useState, useRef, useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/legacy';
import { generateCSV, downloadCSV } from '@/lib/csv';
import { businessProfileApi } from '@/lib/api';
import { MissingColumnsError, parseCSVFile } from './parse-csv-file';
import { useColumnTitle } from './column-title';
import { useCsvErrorText } from './csv-error-text';
import type { ColumnDef, ImportExportDrawerProps, ImportExportRecord, ImportResult } from './types';
import { importErrorText } from '@/lib/api/error-text';

interface ImportTabProps {
  record: ImportExportRecord;
  importColumns: ColumnDef[];
  templateRows: Record<string, string>[];
  onImport: ImportExportDrawerProps['onImport'];
  onImportSuccess: () => void;
  getToken: () => string | null;
  importResultExtra?: ImportExportDrawerProps['importResultExtra'];
  formatNote?: ImportExportDrawerProps['formatNote'];
}

/** CSV upload, preview of the parsed rows, import and its result. */
export function ImportTab({
  record,
  importColumns,
  templateRows,
  onImport,
  onImportSuccess,
  getToken,
  importResultExtra,
  formatNote,
}: ImportTabProps) {
  const t = useTranslations('importExport');
  const { columnTitle } = useColumnTitle();
  const csvErrorText = useCsvErrorText();
  const recordCount = (count: number) => t(`records.${record}.count`, { count });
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
          setParseError(
            err instanceof MissingColumnsError
              ? t('missingColumns', { columns: err.columns.map((c) => `"${c}"`).join(', ') })
              : t('parseFailed'),
          );
          setParsedRows([]);
        }
      };
      reader.readAsText(f);
    },
    [importColumns, t],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) processFile(f);
    // Browsers fire no change for the same file again; a corrected file picked again must load
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f && (f.type === 'text/csv' || f.name.endsWith('.csv'))) {
      processFile(f);
    } else {
      setParseError(t('dropCsv'));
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
      setImportError(csvErrorText(err, t(`records.${record}.importFailed`)));
    } finally {
      setIsLoading(false);
    }
  };

  const downloadTemplate = async () => {
    const token = getToken();
    if (!token) return;
    const headers = importColumns.map(c => c.label);
    const rows = templateRows.map(row =>
      importColumns.map(c => row[c.key] ?? ''),
    );
    const csv = generateCSV(headers, rows, await businessProfileApi.csvSeparator(token));
    // The file's name stays English like its headers
    downloadCSV(csv, `${record === 'entity' ? 'entities' : `${record}s`}-template.csv`);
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
    if (col) return columnTitle(col);
    if (key.startsWith('attr:')) return key.substring(5);
    return key;
  };

  const normalizeErrors = (errors: ImportResult['errors']): string[] =>
    errors.map(e =>
      typeof e === 'string' ? importErrorText(e) : e.row != null ? t('rowError', { row: e.row, error: importErrorText(e.error) }) : importErrorText(e.error),
    );

  return (
    <div className="space-y-4">
      {/* Format guide */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h4 className="text-sm font-semibold text-blue-900 mb-2">{t('csvFormat')}</h4>
        <p className="text-sm text-blue-700 mb-1">{t('formatColumns')}</p>
        <div className="text-sm text-blue-700 grid grid-cols-2 gap-x-6 gap-y-0.5">
          {importColumns.map(col => (
            <div key={col.key}>
              <strong>{col.label}</strong>
              {columnTitle(col) !== col.label && ` (${columnTitle(col)})`} {col.required ? t('required') : t('optional')}
            </div>
          ))}
        </div>
        <p className="text-sm text-blue-600 mt-2 italic">{t(`records.${record}.sameKey`)}</p>
        {formatNote && <p className="text-sm text-blue-700 mt-2">{formatNote}</p>}
        <button
          type="button"
          onClick={downloadTemplate}
          className="mt-2 text-sm text-blue-600 hover:text-blue-800 underline"
        >
          {t('downloadTemplate')}
        </button>
      </div>

      {/* Upload zone */}
      <div>
        <label htmlFor="import-csv-file" className="block text-sm font-medium text-gray-700 mb-2">
          {t('selectFile')}
        </label>
        {/* A click or a dropped file on the zone; the keyboard reaches the file input inside it */}
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={e => { e.preventDefault(); setIsDragOver(false); }}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-blue-500 ${
            isDragOver
              ? 'border-blue-400 bg-blue-50'
              : 'border-gray-300 hover:border-blue-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            id="import-csv-file"
            accept=".csv"
            onChange={handleFileChange}
            onClick={(e) => e.stopPropagation()}
            className="sr-only"
          />
          <svg aria-hidden="true" className="mx-auto h-9 w-9 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <p className="mt-2 text-sm text-gray-600">
            {file ? (
              <span className="font-medium text-blue-600">{file.name}</span>
            ) : (
              t.rich('dropZone', { strong: (chunks) => <span className="font-medium text-blue-600">{chunks}</span> })
            )}
          </p>
          <p className="text-xs text-gray-500 mt-1">{t('csvOnly')}</p>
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
            {previewKeys.some(k => k.startsWith('attr:'))
              ? t('previewAttributes', {
                  records: recordCount(parsedRows.length),
                  attributes: previewKeys.filter(k => k.startsWith('attr:')).length,
                })
              : t('preview', { records: recordCount(parsedRows.length) })}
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
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">
                      {t('moreColumns', { count: previewKeys.length - 6 })}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {parsedRows.slice(0, 10).map((row, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 text-sm text-gray-500">{i + 1}</td>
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
              <p className="px-3 py-2 text-sm text-gray-500 text-center bg-gray-50">
                {t('moreRows', { count: parsedRows.length - 10 })}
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
              {[
                ...(result.created > 0 ? [t('created', { count: result.created })] : []),
                ...(result.updated > 0 ? [t('updated', { count: result.updated })] : []),
                ...(result.created === 0 && result.updated === 0 ? [t('noChanges')] : []),
                ...(result.errors.length > 0 ? [t('failed', { count: result.errors.length })] : []),
              ].join(', ')}
            </p>
          </div>
          {importResultExtra?.(parsedRows)}
          {result.errors.length > 0 && (
            <div className="max-h-32 overflow-y-auto">
              <h5 className="text-sm font-medium text-red-700 mb-1">{t('errors')}</h5>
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
            {parsedRows.length > 0 ? t('importRecords', { records: recordCount(parsedRows.length) }) : t('import')}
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
            {t('importAnother')}
          </Button>
        )}
      </div>
    </div>
  );
}
