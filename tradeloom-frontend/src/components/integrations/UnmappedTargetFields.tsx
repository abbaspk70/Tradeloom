'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { matchSourceField } from '@tradeloom/contracts';
import type { FieldDefinitionResponse } from '@/lib/api';

interface UnmappedTargetFieldsProps {
  sourceFields: FieldDefinitionResponse[];
  targetFields: FieldDefinitionResponse[];
  /** Store fields a row maps (disabled rows included, removed rows not) */
  mappedTargetKeys: Set<string>;
  /** Adds a row for the store field, with the source field matched by name or none to pick */
  onAdd: (targetKey: string, sourceKey: string | undefined) => void;
}

/**
 * The store fields no row maps yet, required ones first, each with the source field
 * that matches it by name, so a new store field is one click away.
 */
export function UnmappedTargetFields({
  sourceFields,
  targetFields,
  mappedTargetKeys,
  onAdd,
}: UnmappedTargetFieldsProps) {
  const t = useTranslations('integrationMappings.unmapped');
  const [isOpen, setIsOpen] = useState(true);
  const sourceKeys = sourceFields.map((f) => f.key);
  const unmapped = targetFields
    .filter((f) => !mappedTargetKeys.has(f.key))
    .sort((a, b) => Number(!!b.required) - Number(!!a.required));
  if (unmapped.length === 0) return null;

  return (
    <div className="mt-4 rounded-lg border border-dashed border-gray-300">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between px-3 py-2 text-left"
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-600">
          {t('title', { count: unmapped.length })}
        </span>
        <span className="text-xs text-gray-500">{isOpen ? t('hide') : t('show')}</span>
      </button>
      {isOpen && (
        <ul className="divide-y divide-gray-100 border-t border-gray-200">
          {unmapped.map((target) => {
            const sourceKey = matchSourceField(target.key, sourceKeys, {
              reference: target.suggestion?.transformer === 'shopify_reference_gid',
            });
            const source = sourceFields.find((f) => f.key === sourceKey);
            return (
              <li key={target.key} className="grid grid-cols-12 items-center gap-3 px-3 py-2 text-sm">
                <div className="col-span-5 min-w-0">
                  <span className="text-gray-900">{target.label}</span>
                  {target.required && (
                    <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700">{t('required')}</span>
                  )}
                  {target.providerType && (
                    <span className="ml-2 text-xs text-gray-500">{target.providerType}</span>
                  )}
                </div>
                <div className="col-span-5 min-w-0 truncate text-gray-600">
                  {source ? (
                    <>
                      <span className="text-gray-500">← </span>
                      {source.label}
                    </>
                  ) : (
                    <span className="text-gray-500">{t('noMatch')}</span>
                  )}
                </div>
                <div className="col-span-2 text-right">
                  <button
                    type="button"
                    onClick={() => onAdd(target.key, source?.key)}
                    aria-label={t('addField', { field: target.label })}
                    className="rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                  >
                    {t('add')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
