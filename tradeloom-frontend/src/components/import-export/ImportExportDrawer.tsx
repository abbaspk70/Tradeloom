'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { ExportTab } from './ExportTab';
import { ImportTab } from './ImportTab';
import { useEscapeKey } from '@/components/legacy/use-escape-key';
import type { ImportExportDrawerProps } from './types';

export type { ColumnDef, ImportExportDrawerProps, ImportExportRecord, ImportResult } from './types';

export function ImportExportDrawer({
  isOpen,
  defaultTab = 'import',
  onClose,
  onImportSuccess,
  getToken,
  record,
  importColumns,
  templateRows,
  onImport,
  importResultExtra,
  formatNote,
  exportColumns,
  onExport,
  preSelectedIds,
  preSelectedCount,
  filteredSelection,
}: ImportExportDrawerProps) {
  const t = useTranslations('importExport');
  const [activeTab, setActiveTab] = useState<'import' | 'export'>(defaultTab);

  // Open on the tab the caller asked for (Import vs Export button)
  const openKey = isOpen ? defaultTab : null;
  const [lastOpenKey, setLastOpenKey] = useState(openKey);
  if (openKey !== lastOpenKey) {
    setLastOpenKey(openKey);
    if (openKey) setActiveTab(openKey);
  }

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop: a mouse shortcut; the keyboard closes with Escape or the close button */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-40 bg-gray-500 bg-opacity-50 transition-opacity"
        onClick={onClose}
      />

      {/* Drawer panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t(`records.${record}.dialog`)}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-white shadow-xl"
      >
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
              {t('import')}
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
              {t('export')}
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="rounded-md p-1.5 text-gray-500 hover:text-gray-600 hover:bg-gray-100"
          >
            <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {activeTab === 'import' ? (
            <ImportTab
              key="import"
              record={record}
              importColumns={importColumns}
              templateRows={templateRows}
              onImport={onImport}
              onImportSuccess={onImportSuccess}
              getToken={getToken}
              importResultExtra={importResultExtra}
              formatNote={formatNote}
            />
          ) : (
            <ExportTab
              key="export"
              record={record}
              exportColumns={exportColumns}
              onExport={onExport}
              getToken={getToken}
              preSelectedIds={preSelectedIds}
              preSelectedCount={preSelectedCount}
              filteredSelection={filteredSelection}
            />
          )}
        </div>
      </div>
    </>
  );
}
