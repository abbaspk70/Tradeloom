'use client';

import { useTranslations } from 'use-intl';
import type { ColumnDef } from './types';
import { useColumnTitle } from './column-title';

interface ColumnSelectorProps {
  columns: ColumnDef[];
  selected: Set<string>;
  onChange: (selected: Set<string>) => void;
}

/** Export column checkboxes by group; required columns are always on. */
export function ColumnSelector({ columns, selected, onChange }: ColumnSelectorProps) {
  const t = useTranslations('importExport');
  const { columnTitle, groupTitle } = useColumnTitle();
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
        <p className="text-sm font-medium text-gray-700">{t('columnsToInclude')}</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={selectAll}
            className="text-xs text-blue-600 hover:text-blue-800 underline"
          >
            {t('selectAll')}
          </button>
          <button
            type="button"
            onClick={deselectAll}
            className="text-xs text-blue-600 hover:text-blue-800 underline"
          >
            {t('deselectAll')}
          </button>
        </div>
      </div>

      {Array.from(groups.entries()).map(([groupName, cols]) => (
        <div key={groupName}>
          {groups.size > 1 && (
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">
              {groupTitle(groupName)}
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
                <span className={col.required ? 'text-gray-500' : 'text-gray-700'}>
                  {columnTitle(col)}
                  {col.required && (
                    <span className="ml-1 text-xs text-gray-500">{t('required')}</span>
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
