'use client';

import { useId } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/legacy';
import type { FieldDefinitionResponse, TransformerResponse } from '@/lib/api';
import { FieldMappingRow, withTargetField } from './FieldMappingRow';
import type { FieldGroup, LocalFieldMapping } from './FieldMappingRow';
import { UnmappedTargetFields } from './UnmappedTargetFields';

interface FieldMappingEditorProps {
  /** Every mapping, including the ones marked deleted (removed on save). */
  fieldMappings: LocalFieldMapping[];
  onChange: (fieldMappings: LocalFieldMapping[]) => void;
  sourceFields: FieldDefinitionResponse[];
  targetFields: FieldDefinitionResponse[];
  transformers: TransformerResponse[];
  isLoadingFields: boolean;
  areFieldsReady: boolean;
}

/** A mapping set's field mappings: add, edit and remove rows; the form saves them. */
export function FieldMappingEditor({
  fieldMappings,
  onChange,
  sourceFields,
  targetFields,
  transformers,
  isLoadingFields,
  areFieldsReady,
}: FieldMappingEditorProps) {
  const formId = useId(); // Stable ID for generating unique keys
  const t = useTranslations('integrationMappings.editor');

  const addFieldMapping = () => {
    onChange([
      ...fieldMappings,
      {
        internalField: sourceFields[0]?.key || '',
        transformer: 'string',
        ...withTargetField(targetFields[0]?.key || '', targetFields),
        enabled: true,
        isNew: true,
      },
    ]);
  };

  // A row for a store field from the not-mapped list; no source when none matches by name
  const addTargetField = (targetKey: string, sourceKey: string | undefined) => {
    onChange([
      ...fieldMappings,
      {
        internalField: sourceKey ?? '',
        transformer: 'string',
        ...withTargetField(targetKey, targetFields),
        enabled: true,
        isNew: true,
      },
    ]);
  };

  const updateFieldMapping =(index: number, updates: Partial<LocalFieldMapping>) => {
    onChange(
      fieldMappings.map((fm, i) => (i === index ? { ...fm, ...updates } : fm))
    );
  };

  const removeFieldMapping = (index: number) => {
    const fm = fieldMappings[index];
    if (fm.id) {
      // Mark existing mapping for deletion
      onChange(
        fieldMappings.map((f, i) => (i === index ? { ...f, isDeleted: true } : f))
      );
    } else {
      // Remove new mapping
      onChange(fieldMappings.filter((_, i) => i !== index));
    }
  };

  const visibleMappings = fieldMappings.filter((fm) => !fm.isDeleted);

  // Group source fields by their group property for optgroup rendering
  const groupedSourceFields = (() => {
    const groups: FieldGroup[] = [];
    const seen = new Map<string, FieldDefinitionResponse[]>();
    for (const f of sourceFields) {
      const g = f.group || t('otherGroup');
      if (!seen.has(g)) {
        const arr: FieldDefinitionResponse[] = [];
        seen.set(g, arr);
        groups.push({ label: g, fields: arr });
      }
      seen.get(g)!.push(f);
    }
    return groups;
  })();

  // Group target fields: standard fields vs metafields
  const groupedTargetFields = (() => {
    const standardFields = targetFields.filter(f => !f.key.startsWith('metafields.'));
    const metafields = targetFields.filter(f => f.key.startsWith('metafields.'));
    const groups: FieldGroup[] = [];

    if (standardFields.length > 0) {
      groups.push({ label: t('standardFields'), fields: standardFields });
    }
    if (metafields.length > 0) {
      groups.push({ label: t('metafields'), fields: metafields });
    }

    return groups;
  })();

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">{t('title')}</h4>
          {visibleMappings.length > 0 && (
            <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-medium text-blue-700 bg-blue-100 rounded-full">
              {visibleMappings.length}
            </span>
          )}
        </div>
        <Button onClick={addFieldMapping} size="sm" disabled={!areFieldsReady}>
          {t('add')}
        </Button>
      </div>

      {visibleMappings.length === 0 && !isLoadingFields ? (
        <div className="flex flex-col items-center justify-center py-8 border-2 border-dashed border-gray-200 rounded-lg">
          <svg className="w-10 h-10 text-gray-300 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
          </svg>
          <p className="text-sm text-gray-500">{t('none')}</p>
          <p className="text-xs text-gray-500 mt-1">{t('noneHint')}</p>
        </div>
      ) : (
        <div className="space-y-2 relative">
          {/* Loading overlay */}
          {isLoadingFields && visibleMappings.length > 0 && (
            <div className="absolute inset-0 bg-white/70 z-10 flex items-center justify-center rounded-lg backdrop-blur-[1px]">
              <div className="flex items-center gap-2 px-4 py-2 bg-white rounded-lg shadow-sm border border-gray-200 text-sm text-gray-600">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                {t('loading')}
              </div>
            </div>
          )}

          {/* Column headers */}
          <div className="grid grid-cols-12 gap-3 items-center px-3 pb-1">
            <div className="col-span-4 text-xs font-medium text-gray-500 uppercase tracking-wider">{t('source')}</div>
            <div className="col-span-4 text-xs font-medium text-gray-500 uppercase tracking-wider">{t('target')}</div>
            <div className="col-span-3 text-xs font-medium text-gray-500 uppercase tracking-wider">{t('transformer')}</div>
            <div className="col-span-1"></div>
          </div>

          {fieldMappings.map((fm, index) => {
            if (fm.isDeleted) return null;
            return (
              <FieldMappingRow
                key={fm.id || `${formId}-new-${index}`}
                mapping={fm}
                sourceFields={sourceFields}
                targetFields={targetFields}
                groupedSourceFields={groupedSourceFields}
                groupedTargetFields={groupedTargetFields}
                transformers={transformers}
                onUpdate={(updates) => updateFieldMapping(index, updates)}
                onRemove={() => removeFieldMapping(index)}
              />
            );
          })}
        </div>
      )}

      {areFieldsReady && (
        <UnmappedTargetFields
          sourceFields={sourceFields}
          targetFields={targetFields}
          mappedTargetKeys={new Set(visibleMappings.map((fm) => fm.externalField))}
          onAdd={addTargetField}
        />
      )}
    </div>
  );
}
