'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'use-intl';
import { Card, Button } from '@/components/legacy';
import { useAuth } from '@/contexts/AuthContext';
import { manualSyncApi, entityTypeApi, nodeTypeApi, serviceTemplateApi } from '@/lib/api';

interface ManualSyncProps {
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

interface SelectOption {
  key: string;
  label: string;
}

type SyncKind = 'entity' | 'node' | 'service' | 'location' | 'trade_in';

// Each kind's texts; a kind with `all` is filtered by its type
const SECTIONS = [
  { kind: 'entity', title: 'entities', hint: 'entitiesHint', all: 'allEntityTypes' },
  { kind: 'node', title: 'nodes', hint: 'nodesHint', all: 'allNodeTypes' },
  { kind: 'service', title: 'services', hint: 'servicesHint', all: 'allServiceTypes' },
  { kind: 'location', title: 'locations', hint: 'locationsHint', all: null },
  { kind: 'trade_in', title: 'tradeIn', hint: 'tradeInHint', all: null },
] as const satisfies readonly { kind: SyncKind; title: string; hint: string; all: string | null }[];

export function ManualSync({ onError, onSuccess }: ManualSyncProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrations.manualSync');
  const tIntegrations = useTranslations('integrations');
  const [isLoading, setIsLoading] = useState<SyncKind | null>(null);

  // Filter options per kind
  const [typeOptions, setTypeOptions] = useState<Partial<Record<SyncKind, SelectOption[]>>>({});
  // Selected filter per kind ('' = all)
  const [selected, setSelected] = useState<Partial<Record<SyncKind, string>>>({});

  // Fetch filter options
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    Promise.all([entityTypeApi.getAll(token), nodeTypeApi.getAll(token), serviceTemplateApi.getAll(token)])
      .then(([entityTypesData, nodeTypesData, templatesData]) => {
        setTypeOptions({
          entity: entityTypesData.map((type) => ({ key: type.key, label: type.label })),
          node: nodeTypesData.map((type) => ({ key: type.key, label: type.label })),
          service: templatesData.map((type) => ({ key: type.key, label: type.name })),
        });
      })
      // Filter options are optional
      .catch(() => {});
  }, [getToken]);

  const handleSync = async (kind: SyncKind) => {
    const token = getToken();
    if (!token) return;

    const filterKey = selected[kind] || undefined;
    setIsLoading(kind);
    try {
      let result;
      switch (kind) {
        case 'entity':
          result = await manualSyncApi.syncAllEntities(token, filterKey);
          break;
        case 'node':
          result = await manualSyncApi.syncAllNodes(token, filterKey);
          break;
        case 'service':
          result = await manualSyncApi.syncAllServices(token, filterKey);
          break;
        case 'location':
          result = await manualSyncApi.syncBulk(token, 'location');
          break;
        case 'trade_in':
          result = await manualSyncApi.syncBulk(token, 'trade_in');
          break;
      }
      onSuccess(t('started', { count: result.count, type: tIntegrations(`resourceTypes.${kind}`) }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('failed'));
    } finally {
      setIsLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-medium text-gray-900 mb-2">{t('title')}</h2>
            <p className="text-sm text-gray-500">{t('intro')}</p>
          </div>

          {SECTIONS.map((section) => (
            <div key={section.kind} className="border-t pt-4">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <h4 className="text-sm font-medium text-gray-900">{t(section.title)}</h4>
                  <p className="text-xs text-gray-500 mt-1">{t(section.hint)}</p>
                </div>
                <div className="flex items-center gap-3">
                  {section.all && (
                    <select
                      aria-label={t('filterFor', { what: t(section.title) })}
                      value={selected[section.kind] ?? ''}
                      onChange={(e) => setSelected((prev) => ({ ...prev, [section.kind]: e.target.value }))}
                      className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">{t(section.all)}</option>
                      {(typeOptions[section.kind] ?? []).map((option) => (
                        <option key={option.key} value={option.key}>{option.label}</option>
                      ))}
                    </select>
                  )}
                  <Button onClick={() => handleSync(section.kind)} disabled={isLoading !== null} size="sm">
                    {isLoading === section.kind ? t('syncing') : t(section.title)}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
