'use client';

import { useTranslations } from 'use-intl';
interface NodeTypeFilterPickerProps {
  nodeTypes: Array<{ id: string; key: string; label: string }>;
  /** Selected node type keys; empty = services for all node types. */
  value: string[];
  onChange: (value: string[]) => void;
}

const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

/** A node mapping set's node type filter: which node types carry their entity's services. */
export function NodeTypeFilterPicker({ nodeTypes, value, onChange }: NodeTypeFilterPickerProps) {
  const t = useTranslations('integrationMappings.nodeTypeFilter');
  return (
    <div className="col-span-3">
      <span id="node-type-filter" className={labelClass}>
        {t('label')}
        <span className="text-gray-500 font-normal ml-1">{t('optional')}</span>
      </span>
      <p className="text-xs text-gray-500 mb-2">
        {t('hint')}
      </p>
      {nodeTypes.length === 0 ? (
        <p className="text-sm text-gray-500 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
          {t('none')}
        </p>
      ) : (
        <div role="group" aria-labelledby="node-type-filter" className="flex flex-wrap gap-2">
          {nodeTypes.map((nt) => {
            const isSelected = value.includes(nt.key);
            return (
              <button
                key={nt.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  if (isSelected) {
                    onChange(value.filter((k) => k !== nt.key));
                  } else {
                    onChange([...value, nt.key]);
                  }
                }}
                className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-blue-50 border-blue-300 text-blue-700'
                    : 'bg-white border-gray-300 text-gray-700 hover:border-gray-400'
                }`}
              >
                {nt.label}
                {isSelected && (
                  <span className="ml-1.5 text-blue-500" aria-hidden="true">✓</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {value.length > 0 && (
        <p className="text-xs text-blue-600 mt-2">
          {t('selected', { types: value.map((key) => nodeTypes.find((nt) => nt.key === key)?.label ?? key).join(', ') })}
        </p>
      )}
    </div>
  );
}
