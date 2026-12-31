'use client';

import { useTranslations } from 'use-intl';
import { SearchableSelect } from '@/components/legacy';
import type { SearchableSelectOption } from '@/components/legacy';
import { EntityPicker } from '@/components/entities/EntityPicker';
import type { PageMeta, PartAvailability } from '@/types';
import { usePartAvailability } from './part-availability';
import { SearchIcon } from './icons';

export type ServiceStatusFilter = 'all' | 'active' | 'inactive';

interface ServiceFiltersProps {
  search: string;
  onSearchChange: (search: string) => void;
  templateId: string;
  onTemplateChange: (templateId: string) => void;
  entityId: string;
  onEntityChange: (entityId: string) => void;
  status: ServiceStatusFilter;
  onStatusChange: (status: ServiceStatusFilter) => void;
  availability: PartAvailability | '';
  onAvailabilityChange: (availability: PartAvailability | '') => void;
  onClear: () => void;
  templateOptions: SearchableSelectOption[];
  pageMeta: PageMeta | null;
  hasActiveFilters: boolean;
}

/** Search box, template/entity/status filters and the result count of the services list. */
export function ServiceFilters({
  search,
  onSearchChange,
  templateId,
  onTemplateChange,
  entityId,
  onEntityChange,
  status,
  onStatusChange,
  availability,
  onAvailabilityChange,
  onClear,
  templateOptions,
  pageMeta,
  hasActiveFilters,
}: ServiceFiltersProps) {
  const t = useTranslations('services.filters');
  const tk = useTranslations('catalog');
  const availabilityOptions = usePartAvailability().options;
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
      <div className="flex flex-col lg:flex-row gap-4">
        {/* Search */}
        <div className="flex-1">
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <SearchIcon />
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('search')}
              className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 text-sm"
            />
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3">
          <div className="w-48">
            <SearchableSelect
              options={templateOptions}
              value={templateId}
              onChange={onTemplateChange}
              placeholder={t('allTypes')}
              searchPlaceholder={t('searchTypes')}
              emptyMessage={t('noTypes')}
            />
          </div>

          <div className="w-48">
            <EntityPicker
              value={entityId}
              onChange={(entity) => onEntityChange(entity?.id ?? '')}
              placeholder={t('allEntities')}
            />
          </div>

          <div className="w-44">
            <SearchableSelect
              options={availabilityOptions}
              value={availability}
              onChange={(v) => onAvailabilityChange(v as PartAvailability | '')}
              placeholder={t('allAvailability')}
            />
          </div>

          <div className="w-36">
            <SearchableSelect
              options={[
                { value: 'active', label: tk('active') },
                { value: 'inactive', label: tk('inactive') },
              ]}
              value={status === 'all' ? '' : status}
              onChange={(v) => onStatusChange((v || 'all') as ServiceStatusFilter)}
              placeholder={t('allStatuses')}
            />
          </div>

          {hasActiveFilters && (
            <button
              onClick={onClear}
              className="px-3 py-2 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
            >
              {t('clear')}
            </button>
          )}
        </div>
      </div>

      {/* Results count */}
      <div className="mt-3 text-sm text-gray-500">
        {pageMeta && (hasActiveFilters ? t('countFiltered', { count: pageMeta.total }) : t('count', { count: pageMeta.total }))}
      </div>
    </div>
  );
}
