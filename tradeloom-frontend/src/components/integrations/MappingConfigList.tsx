'use client';

import { Card, Button } from '@/components/legacy';
import { useTranslations } from 'use-intl';
import { useIntegrationLabels } from './use-integration-labels';
import type { MappingSet } from '@/types';

interface MappingSetListProps {
  mappingSets: MappingSet[];
  isLoading: boolean;
  onEdit: (mappingSet: MappingSet) => void;
  onDelete: (id: string) => void;
}

const providerColors: Record<string, string> = {
  shopify: 'bg-green-100 text-green-800',
  woocommerce: 'bg-purple-100 text-purple-800',
  magento: 'bg-orange-100 text-orange-800',
  bigcommerce: 'bg-blue-100 text-blue-800',
  custom: 'bg-gray-100 text-gray-800',
};

export function MappingSetList({ mappingSets, isLoading, onEdit, onDelete }: MappingSetListProps) {
  const t = useTranslations('integrationMappings.list');
  const tIntegrations = useTranslations('integrations');
  const labels = useIntegrationLabels();
  if (isLoading) {
    return (
      <Card padding="none">
        <div className="animate-pulse p-4 space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-4">
              <div className="h-4 bg-gray-200 rounded w-20"></div>
              <div className="h-4 bg-gray-200 rounded w-32"></div>
              <div className="h-4 bg-gray-200 rounded w-24"></div>
            </div>
          ))}
        </div>
      </Card>
    );
  }

  if (mappingSets.length === 0) {
    return (
      <Card className="text-center py-12">
        <div className="text-gray-500">
          <svg className="mx-auto h-12 w-12 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
          </svg>
          <p className="mt-4 text-sm font-medium">{t('none')}</p>
          <p className="mt-1 text-sm text-gray-500">{t('noneHint')}</p>
        </div>
      </Card>
    );
  }

  return (
    <Card padding="none">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('provider')}</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('resourceType')}</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('targetType')}</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('fields')}</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('status')}</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {mappingSets.map((mappingSet) => (
              <tr key={mappingSet.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${providerColors[mappingSet.provider] || 'bg-gray-100 text-gray-800'}`}>
                    {mappingSet.provider}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {labels.resourceType(mappingSet.resourceType)}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                  {labels.targetType(mappingSet.targetType)}
                  {mappingSet.targetSubtype && <span className="ml-1 font-mono text-xs text-gray-500">{mappingSet.targetSubtype}</span>}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {t('fieldCount', { count: mappingSet.fieldMappings?.length || 0 })}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    mappingSet.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                  }`}>
                    {mappingSet.isActive ? tIntegrations('active') : tIntegrations('inactive')}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2">
                  <Button variant="secondary" size="sm" onClick={() => onEdit(mappingSet)}>
                    {t('edit')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="text-red-600 hover:text-red-700"
                    onClick={() => {
                      if (confirm(t('confirmDelete', { from: labels.resourceType(mappingSet.resourceType), to: labels.targetType(mappingSet.targetType) }))) {
                        onDelete(mappingSet.id);
                      }
                    }}
                  >
                    {t('delete')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// Keep backwards compatible export
export { MappingSetList as MappingConfigList };

