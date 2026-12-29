'use client';

import { useTranslations } from 'use-intl';
import type { ServiceTemplate, UpdateServiceTemplateData } from '@/types';

// A service type's option as the form edits it: number fields as typed text ('' = not
// set). `id` is set for a saved option, `key` once it has one (fixed from then on).
export interface OptionRow {
  id?: string;
  key: string | null;
  label: string;
  warrantyMonths: string;
  durationMinutes: string;
  durationMaxMinutes: string;
  description: string;
  isActive: boolean;
}

const numberText = (value: number | null): string => (value == null ? '' : String(value));
const toOptionalInt = (value: string): number | null => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

const emptyRow = (): OptionRow => ({
  key: null,
  label: '',
  warrantyMonths: '',
  durationMinutes: '',
  durationMaxMinutes: '',
  description: '',
  isActive: true,
});

/** A new type's options: one, unnamed. */
export const newTypeOptions = (): OptionRow[] => [emptyRow()];

/** A saved type's options, in display order. */
export const toOptionRows = (options: ServiceTemplate['options']): OptionRow[] =>
  options.map((option) => ({
    id: option.id,
    key: option.key,
    label: option.label ?? '',
    warrantyMonths: numberText(option.warrantyMonths),
    durationMinutes: numberText(option.durationMinutes),
    durationMaxMinutes: numberText(option.durationMaxMinutes),
    description: option.description ?? '',
    isActive: option.isActive,
  }));

/** The rows as the API takes them: the whole list, in display order. */
export const toOptionInputs = (rows: OptionRow[]): NonNullable<UpdateServiceTemplateData['options']> =>
  rows.map((row) => ({
    ...(row.id && { id: row.id }),
    label: row.label.trim() || null,
    isActive: row.isActive,
    warrantyMonths: toOptionalInt(row.warrantyMonths),
    durationMinutes: toOptionalInt(row.durationMinutes),
    durationMaxMinutes: toOptionalInt(row.durationMaxMinutes),
    description: row.description.trim() || null,
  }));

interface ServiceOptionsEditorProps {
  options: OptionRow[];
  optionsLabel: string;
  onChange: (options: OptionRow[], optionsLabel: string) => void;
}

/**
 * A service type's options (a repair's part types). A type always has one; while it has
 * only one, that one has no name and the screens show no choice. Adding an option first
 * names the existing one, which its services keep (docs/design/service-model.md).
 */
export function ServiceOptionsEditor({ options, optionsLabel, onChange }: ServiceOptionsEditorProps) {
  const t = useTranslations('serviceOptions');
  const unnamedOnly = options.length === 1 && !options[0].label && !options[0].key;
  const update = (index: number, fields: Partial<OptionRow>) =>
    onChange(options.map((row, i) => (i === index ? { ...row, ...fields } : row)), optionsLabel);
  const move = (index: number, by: number) => {
    const next = [...options];
    const [row] = next.splice(index, 1);
    next.splice(index + by, 0, row);
    onChange(next, optionsLabel);
  };
  const inputClass = 'px-2 py-1 border border-gray-300 rounded text-sm';

  if (unnamedOnly) {
    return (
      <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
        <h3 className="text-sm font-semibold text-gray-800 mb-2">{t('title')}</h3>
        <p className="text-sm text-gray-600 mb-3">
          {t('none')}
        </p>
        <button
          type="button"
          onClick={() => onChange([...options, emptyRow()], optionsLabel)}
          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
        >
          {t('addOptions')}
        </button>
      </div>
    );
  }

  return (
    <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
      <h3 className="text-sm font-semibold text-gray-800 mb-4">{t('title')}</h3>
      <div className="mb-4">
        <label htmlFor="service-options-editor-what-the-options-are-called" className="block text-xs font-medium text-gray-600 mb-1">{t('label')}</label>
        <input id="service-options-editor-what-the-options-are-called"
          type="text"
          value={optionsLabel}
          onChange={(e) => onChange(options, e.target.value)}
          className={`w-full ${inputClass} py-2 rounded-lg`}
          placeholder={t('labelPlaceholder')}
        />
      </div>
      {options.some((row) => row.id) && options.length > 1 && !options[0].key && (
        <p className="text-xs text-gray-500 mb-2">
          {t('nameFirst')}
        </p>
      )}
      <div className="space-y-2">
        <div className="grid grid-cols-12 gap-2 text-xs font-medium text-gray-500 px-1">
          <div className="col-span-3">{t('name')}</div>
          <div className="col-span-2">{t('warranty')}</div>
          <div className="col-span-3">{t('time')}</div>
          <div className="col-span-1">{t('active')}</div>
          <div className="col-span-3"></div>
        </div>
        {options.map((row, index) => (
          <div key={row.id ?? `new-${index}`} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-gray-200">
            <div className="col-span-3">
              <input
                type="text"
                value={row.label}
                onChange={(e) => update(index, { label: e.target.value })}
                className={`w-full ${inputClass}`}
                placeholder={row.id ? t('currentPlaceholder') : t('newPlaceholder')}
                aria-label={t('optionName')}
                required={options.length > 1}
              />
              {row.key && <p className="mt-0.5 text-[11px] text-gray-500 font-mono">{row.key}</p>}
            </div>
            <input
              type="number"
              min={0}
              max={120}
              value={row.warrantyMonths}
              onChange={(e) => update(index, { warrantyMonths: e.target.value })}
              className={`col-span-2 ${inputClass}`}
              placeholder="—"
              aria-label={t('warranty')}
            />
            <div className="col-span-3 flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={43200}
                value={row.durationMinutes}
                onChange={(e) => update(index, { durationMinutes: e.target.value })}
                className={`w-full min-w-0 ${inputClass}`}
                placeholder="—"
                aria-label={t('timeMin')}
              />
              <span className="text-gray-500">–</span>
              <input
                type="number"
                min={toOptionalInt(row.durationMinutes) ?? 1}
                max={43200}
                value={row.durationMaxMinutes}
                onChange={(e) => update(index, { durationMaxMinutes: e.target.value })}
                className={`w-full min-w-0 ${inputClass}`}
                placeholder="—"
                aria-label={t('timeUpTo')}
              />
            </div>
            <div className="col-span-1 flex justify-center">
              <input
                type="checkbox"
                checked={row.isActive}
                onChange={(e) => update(index, { isActive: e.target.checked })}
                className="rounded"
                aria-label={t('active')}
              />
            </div>
            <div className="col-span-3 flex justify-end gap-2 text-sm">
              <button type="button" onClick={() => move(index, -1)} disabled={index === 0} className="text-gray-500 disabled:opacity-30" title={t('moveUp')} aria-label={t('moveUp')}>↑</button>
              <button type="button" onClick={() => move(index, 1)} disabled={index === options.length - 1} className="text-gray-500 disabled:opacity-30" title={t('moveDown')} aria-label={t('moveDown')}>↓</button>
              <button
                type="button"
                onClick={() => onChange(options.filter((_, i) => i !== index), optionsLabel)}
                disabled={options.length === 1}
                className="text-red-500 hover:text-red-700 disabled:opacity-30"
                title={options.length === 1 ? t('keepOne') : t('remove')}
                aria-label={options.length === 1 ? t('keepOne') : t('remove')}
              >
                ×
              </button>
            </div>
            <input
              type="text"
              value={row.description}
              onChange={(e) => update(index, { description: e.target.value })}
              className={`col-span-12 ${inputClass}`}
              placeholder={t('descriptionPlaceholder', { example: 'Originaldel till {entity_name}' })}
              aria-label={t('optionDescription')}
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange([...options, emptyRow()], optionsLabel)}
        className="mt-2 text-xs text-indigo-600 hover:text-indigo-800 font-medium"
      >
        {t('addOption')}
      </button>
    </div>
  );
}
