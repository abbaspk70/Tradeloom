'use client';

import { useTranslations } from 'use-intl';
import { EntityPicker } from '@/components/entities/EntityPicker';
import type { TradeInEntityRef } from '@/types';

interface EntityChipsProps {
  entities: TradeInEntityRef[];
  onChange: (entities: TradeInEntityRef[]) => void;
}

/** Chosen entities as removable chips, and a picker that adds one more. */
export function EntityChips({ entities, onChange }: EntityChipsProps) {
  const t = useTranslations('tradeIn.chips');
  return (
    <div className="space-y-2">
      {entities.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {entities.map((entity) => (
            <span key={entity.id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs text-indigo-700">
              {entity.name}
              <button
                type="button"
                onClick={() => onChange(entities.filter((e) => e.id !== entity.id))}
                className="text-indigo-400 hover:text-indigo-700"
                aria-label={t('remove', { name: entity.name })}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <EntityPicker
        value=""
        placeholder={t('add')}
        onChange={(entity) => {
          if (entity && !entities.some((e) => e.id === entity.id)) {
            onChange([...entities, { id: entity.id, name: entity.name, slug: entity.slug }]);
          }
        }}
      />
    </div>
  );
}
