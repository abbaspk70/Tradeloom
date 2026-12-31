'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { entityApi } from '@/lib/api';
import { SearchableSelect } from '@/components/legacy';
import type { SearchableSelectOption } from '@/components/legacy';
import type { Entity } from '@/types';
import { useEntitySearch } from './useEntitySearch';

interface EntityPickerProps {
  /** Selected entity id, or '' for none. */
  value: string;
  /** User picked an entity (with its variants), or cleared the selection. */
  onChange: (entity: Entity | null) => void;
  placeholder?: string;
  required?: boolean;
  emptyMessage?: string;
  /** The trigger's id, so a `<label htmlFor>` names it */
  id?: string;
}

/**
 * Entity select that searches the server (tenants can have thousands of entities)
 * and looks up the selected entity by id, so nothing loads the whole list.
 */
export function EntityPicker({
  value,
  onChange,
  placeholder,
  required = false,
  emptyMessage,
  id,
}: EntityPickerProps) {
  const t = useTranslations('entityPicker');
  const { getToken } = useAuth();
  const [search, setSearch] = useState('');
  const { entities: options, isLoading } = useEntitySearch(search);
  const [resolved, setResolved] = useState<Entity | null>(null);

  const inOptions = value ? (options.find((e) => e.id === value) ?? null) : null;
  const current = inOptions ?? (resolved?.id === value ? resolved : null);

  // A value set from outside that is not among the results: look it up by id
  useEffect(() => {
    if (!value || current) return;
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    entityApi
      .getPage(token, { ids: [value], limit: 1 })
      .then((result) => {
        const entity = result.data[0];
        if (cancelled || !entity) return;
        setResolved(entity);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getToken, value, current]);

  const selectOptions = useMemo<SearchableSelectOption[]>(
    () => options.map((e) => ({ value: e.id, label: e.name, description: e.slug })),
    [options],
  );

  return (
    <SearchableSelect
      id={id}
      options={selectOptions}
      value={value}
      onChange={(id) => onChange(options.find((e) => e.id === id) ?? null)}
      onSearchChange={setSearch}
      selectedLabel={current?.name}
      isLoading={isLoading}
      placeholder={placeholder ?? t('placeholder')}
      searchPlaceholder={t('search')}
      emptyMessage={emptyMessage ?? t('none')}
      required={required}
    />
  );
}
