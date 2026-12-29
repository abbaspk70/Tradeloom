'use client';

import { useTranslations } from 'use-intl';
import type { FieldDefinitionResponse, TransformerResponse } from '@/lib/api';
import type { FieldTransformer } from '@/types';

/** A field mapping as the form edits it; saved on submit. */
export interface LocalFieldMapping {
  id?: string;
  internalField: string;
  externalField: string;
  transformer: FieldTransformer;
  config?: Record<string, unknown>;
  enabled: boolean;
  isNew?: boolean;
  isDeleted?: boolean;
}

export interface FieldGroup {
  label: string;
  fields: FieldDefinitionResponse[];
}

interface FieldMappingRowProps {
  mapping: LocalFieldMapping;
  sourceFields: FieldDefinitionResponse[];
  targetFields: FieldDefinitionResponse[];
  groupedSourceFields: FieldGroup[];
  groupedTargetFields: FieldGroup[];
  transformers: TransformerResponse[];
  onUpdate: (updates: Partial<LocalFieldMapping>) => void;
  onRemove: () => void;
}

/**
 * A row's changes when its target field is chosen: the field's suggested transformer
 * and config (from its store type, e.g. a collection reference → node collections).
 * Only on a choice: loading the form never changes a saved row.
 */
export function withTargetField(
  externalField: string,
  targetFields: FieldDefinitionResponse[],
): Pick<LocalFieldMapping, 'externalField'> & Partial<LocalFieldMapping> {
  const suggestion = targetFields.find((f) => f.key === externalField)?.suggestion;
  if (!suggestion) return { externalField };
  return {
    externalField,
    transformer: suggestion.transformer as FieldTransformer,
    config: suggestion.config,
  };
}

// The transformers that fit the target field, in its order; a saved one that does not fit stays listed
const fittingTransformers = (
  transformers: TransformerResponse[],
  target: FieldDefinitionResponse | undefined,
  current: string,
) => {
  const fitting = target?.transformers;
  if (!fitting) return transformers;
  return transformers
    .filter((t) => fitting.includes(t.key) || t.key === current)
    .sort((a, b) => rank(fitting, a.key) - rank(fitting, b.key));
};
const rank = (fitting: string[], key: string) => (fitting.includes(key) ? fitting.indexOf(key) : fitting.length);

const selectSmClass = 'w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

/** Source field, target field, transformer (with its config), enable and remove for one mapping. */
export function FieldMappingRow({
  mapping: fm,
  sourceFields,
  targetFields,
  groupedSourceFields,
  groupedTargetFields,
  transformers,
  onUpdate,
  onRemove,
}: FieldMappingRowProps) {
  const t = useTranslations('integrationMappings.row');
  const target = targetFields.find((f) => f.key === fm.externalField);
  const targetName = target?.label ?? fm.externalField;
  return (
    <div
      className={`group rounded-lg border transition-colors ${
        fm.enabled
          ? 'bg-white border-gray-200 hover:border-gray-300'
          : 'bg-gray-50 border-gray-200 opacity-60'
      }`}
    >
      <div className="grid grid-cols-12 gap-3 items-center p-3">
        {/* Source Field */}
        <div className="col-span-4">
          <select
            aria-label={t('sourceFor', { target: targetName })}
            value={fm.internalField}
            onChange={(e) =>
              onUpdate({ internalField: e.target.value })
            }
            className={`${selectSmClass}${fm.internalField ? '' : ' border-amber-400 text-gray-500'}`}
          >
            {!fm.internalField && <option value="">{t('pickSource')}</option>}
            {!sourceFields.find((f) => f.key === fm.internalField) && fm.internalField && (
              <option value={fm.internalField}>{t('loadingField', { field: fm.internalField })}</option>
            )}
            {groupedSourceFields.length > 1
              ? groupedSourceFields.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.fields.map((f) => (
                      <option key={f.key} value={f.key}>{f.label}</option>
                    ))}
                  </optgroup>
                ))
              : sourceFields.map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
          </select>
        </div>

        {/* Target Field */}
        <div className="col-span-4">
          <select
            aria-label={t('targetOf')}
            value={fm.externalField}
            onChange={(e) => onUpdate(withTargetField(e.target.value, targetFields))}
            className={selectSmClass}
          >
            {!targetFields.find((f) => f.key === fm.externalField) && fm.externalField && (
              <option value={fm.externalField}>{t('loadingField', { field: fm.externalField })}</option>
            )}
            {groupedTargetFields.length > 1
              ? groupedTargetFields.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.fields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}{f.required ? ' *' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))
              : targetFields.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}{f.required ? ' *' : ''}
                  </option>
                ))}
          </select>
        </div>

        {/* Transformer */}
        <div className="col-span-3">
          <select
            aria-label={t('transformerFor', { target: targetName })}
            value={fm.transformer}
            onChange={(e) =>
              onUpdate({
                transformer: e.target.value as FieldTransformer,
              })
            }
            className={selectSmClass}
          >
            {fittingTransformers(transformers, target, fm.transformer).map((transformer) => (
              <option key={transformer.key} value={transformer.key}>
                {transformer.label}
                {target?.transformers && !target.transformers.includes(transformer.key) ? t('doesNotFit') : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Actions */}
        <div className="col-span-1 flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => onUpdate({ enabled: !fm.enabled })}
            title={fm.enabled ? t('disable') : t('enable')}
            aria-label={fm.enabled ? t('disable') : t('enable')}
            aria-pressed={fm.enabled}
            className={`p-1 rounded transition-colors ${
              fm.enabled
                ? 'text-green-600 hover:bg-green-50'
                : 'text-gray-500 hover:bg-gray-100'
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {fm.enabled ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
              )}
            </svg>
          </button>
          <button
            type="button"
            onClick={() => onRemove()}
            title={t('remove')}
            aria-label={t('remove')}
            className="p-1 rounded text-gray-500 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Transformer Config (shown when transformer has configSchema) */}
      {(() => {
        const transformerDef = transformers.find((t) => t.key === fm.transformer);
        const schema = transformerDef?.configSchema as {
          properties?: Record<string, {
            type?: string;
            enum?: string[];
            description?: string;
          }>;
        } | undefined;
        if (!schema?.properties) return null;

        const properties = Object.entries(schema.properties);
        if (properties.length === 0) return null;

        return (
          <div className="px-3 pb-3 pt-0">
            <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-3">
              <p className="text-xs font-medium text-blue-700 mb-2">{t('config')}</p>
              <div className="grid grid-cols-2 gap-3">
                {properties.map(([propKey, propSchema]) => (
                  <div key={propKey}>
                    <label htmlFor={`${fm.id ?? fm.externalField}-config-${propKey}`} className="block text-xs font-medium text-gray-600 mb-1">
                      {propKey}
                    </label>
                    {propSchema.enum ? (
                      <select
                        id={`${fm.id ?? fm.externalField}-config-${propKey}`}
                        value={(fm.config?.[propKey] as string) || ''}
                        onChange={(e) =>
                          onUpdate({
                            config: { ...fm.config, [propKey]: e.target.value },
                          })
                        }
                        className={selectSmClass}
                      >
                        <option value="">{t('choose')}</option>
                        {propSchema.enum.map((val) => (
                          <option key={val} value={val}>{val}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={`${fm.id ?? fm.externalField}-config-${propKey}`}
                        type="text"
                        value={(fm.config?.[propKey] as string) || ''}
                        onChange={(e) =>
                          onUpdate({
                            config: { ...fm.config, [propKey]: e.target.value },
                          })
                        }
                        placeholder={propSchema.description || propKey}
                        className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
