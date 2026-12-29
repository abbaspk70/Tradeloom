'use client';

import { useTranslations } from 'use-intl';
import type { CustomField, CustomFieldValue, CustomFieldValues } from '@/types';
import { formatCustomFieldCell } from './custom-field-values';

interface CustomFieldInputsProps {
  fields: CustomField[];
  values: CustomFieldValues;
  onChange: (values: CustomFieldValues) => void;
  // Values the record falls back to (a service shows its template's)
  inherited?: CustomFieldValues;
}

const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 text-sm';

/** One input per custom field; an emptied input clears the value. */
export function CustomFieldInputs({ fields, values, onChange, inherited = {} }: CustomFieldInputsProps) {
  const t = useTranslations('customFieldInputs');
  const tk = useTranslations('catalog');
  if (fields.length === 0) return null;

  const set = (key: string, value: CustomFieldValue | undefined) => {
    const next = { ...values };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {fields.map((field) => {
        const value = values[field.key];
        const placeholder = inherited[field.key] !== undefined
          ? t('fromType', { value: formatCustomFieldCell(inherited[field.key]) })
          : undefined;
        return (
          <div key={field.id}>
            <label htmlFor={`custom-field-${field.key}`} className="block text-sm font-medium text-gray-700 mb-1">{field.label}</label>
            {field.type === 'text' && (
              <textarea id={`custom-field-${field.key}`}
                value={typeof value === 'string' ? value : ''}
                onChange={(e) => set(field.key, e.target.value || undefined)}
                placeholder={placeholder}
                rows={2}
                className={inputClass}
              />
            )}
            {field.type === 'number' && (
              <input id={`custom-field-${field.key}`}
                type="number"
                value={typeof value === 'number' ? value : ''}
                onChange={(e) => set(field.key, e.target.value === '' ? undefined : Number(e.target.value))}
                placeholder={placeholder}
                className={inputClass}
              />
            )}
            {field.type === 'boolean' && (
              <select id={`custom-field-${field.key}`}
                value={typeof value === 'boolean' ? String(value) : ''}
                onChange={(e) => set(field.key, e.target.value === '' ? undefined : e.target.value === 'true')}
                className={inputClass}
              >
                <option value="">{placeholder ?? t('notSet')}</option>
                <option value="true">{tk('yes')}</option>
                <option value="false">{tk('no')}</option>
              </select>
            )}
            {field.type === 'textList' && (
              <>
                <textarea id={`custom-field-${field.key}`}
                  value={Array.isArray(value) ? value.join('\n') : ''}
                  onChange={(e) => {
                    const items = e.target.value.split('\n');
                    set(field.key, items.some((item) => item.trim()) ? items : undefined);
                  }}
                  placeholder={placeholder}
                  rows={3}
                  className={inputClass}
                />
                <p className="text-xs text-gray-500 mt-1">{t('onePerLine')}</p>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
