'use client';

import { useState, useEffect } from 'react';
import { Card, Button } from '@/components/ui';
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

export function ManualSync({ onError, onSuccess }: ManualSyncProps) {
  const { getToken } = useAuth();
  const [isLoading, setIsLoading] = useState<string | null>(null);
  
  // Filter options
  const [entityTypes, setEntityTypes] = useState<SelectOption[]>([]);
  const [nodeTypes, setNodeTypes] = useState<SelectOption[]>([]);
  const [serviceTemplates, setServiceTemplates] = useState<SelectOption[]>([]);
  
  // Selected filters
  const [selectedEntityType, setSelectedEntityType] = useState<string>('');
  const [selectedNodeType, setSelectedNodeType] = useState<string>('');
  const [selectedServiceTemplate, setSelectedServiceTemplate] = useState<string>('');

  // Fetch filter options
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    Promise.all([entityTypeApi.getAll(token), nodeTypeApi.getAll(token), serviceTemplateApi.getAll(token)])
      .then(([entityTypesData, nodeTypesData, templatesData]) => {
        setEntityTypes(entityTypesData.map((t) => ({ key: t.key, label: t.label })));
        setNodeTypes(nodeTypesData.map((t) => ({ key: t.key, label: t.label })));
        setServiceTemplates(templatesData.map((t) => ({ key: t.key, label: t.name })));
      })
      // Filter options are optional
      .catch(() => {});
  }, [getToken]);


  const handleSync = async (
    type: 'entity' | 'node' | 'service' | 'location' | 'trade_in',
    filterKey?: string,
  ) => {
    const token = getToken();
    if (!token) return;

    setIsLoading(type);
    try {
      let result;
      switch (type) {
        case 'entity':
          result = await manualSyncApi.syncAllEntities(token, filterKey || undefined);
          break;
        case 'node':
          result = await manualSyncApi.syncAllNodes(token, filterKey || undefined);
          break;
        case 'service':
          result = await manualSyncApi.syncAllServices(token, filterKey || undefined);
          break;
        case 'location':
          result = await manualSyncApi.syncBulk(token, 'location');
          break;
        case 'trade_in':
          result = await manualSyncApi.syncBulk(token, 'trade_in');
          break;
      }
      onSuccess(result.message);
    } catch (err) {
      onError(err instanceof Error ? err.message : `Failed to sync ${type}s`);
    } finally {
      setIsLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-medium text-gray-900 mb-2">Manual Sync</h3>
            <p className="text-sm text-gray-500">
              Trigger manual synchronization of resources to external platforms. 
              This will publish sync events for all resources of the selected type.
            </p>
          </div>

          {/* Entities Section */}
          <div className="border-t pt-4">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h4 className="text-sm font-medium text-gray-900">Sync Entities</h4>
                <p className="text-xs text-gray-500 mt-1">
                  Sync all entities or filter by entity type
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={selectedEntityType}
                  onChange={(e) => setSelectedEntityType(e.target.value)}
                  className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">All Entity Types</option>
                  {entityTypes.map((t) => (
                    <option key={t.key} value={t.key}>{t.label}</option>
                  ))}
                </select>
                <Button
                  onClick={() => handleSync('entity', selectedEntityType)}
                  disabled={isLoading !== null}
                  size="sm"
                >
                  {isLoading === 'entity' ? 'Syncing...' : 'Sync Entities'}
                </Button>
              </div>
            </div>
          </div>

          {/* Nodes Section */}
          <div className="border-t pt-4">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h4 className="text-sm font-medium text-gray-900">Sync Nodes</h4>
                <p className="text-xs text-gray-500 mt-1">
                  Sync all nodes or filter by node type
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={selectedNodeType}
                  onChange={(e) => setSelectedNodeType(e.target.value)}
                  className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">All Node Types</option>
                  {nodeTypes.map((t) => (
                    <option key={t.key} value={t.key}>{t.label}</option>
                  ))}
                </select>
                <Button
                  onClick={() => handleSync('node', selectedNodeType)}
                  disabled={isLoading !== null}
                  size="sm"
                >
                  {isLoading === 'node' ? 'Syncing...' : 'Sync Nodes'}
                </Button>
              </div>
            </div>
          </div>

          {/* Services Section */}
          <div className="border-t pt-4">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h4 className="text-sm font-medium text-gray-900">Sync Services</h4>
                <p className="text-xs text-gray-500 mt-1">
                  Sync all services or filter by service type
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={selectedServiceTemplate}
                  onChange={(e) => setSelectedServiceTemplate(e.target.value)}
                  className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">All Service Types</option>
                  {serviceTemplates.map((t) => (
                    <option key={t.key} value={t.key}>{t.label}</option>
                  ))}
                </select>
                <Button
                  onClick={() => handleSync('service', selectedServiceTemplate)}
                  disabled={isLoading !== null}
                  size="sm"
                >
                  {isLoading === 'service' ? 'Syncing...' : 'Sync Services'}
                </Button>
              </div>
            </div>
          </div>

          {/* Locations Section */}
          <div className="border-t pt-4">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h4 className="text-sm font-medium text-gray-900">Sync Locations</h4>
                <p className="text-xs text-gray-500 mt-1">Sync every location (Settings → Locations)</p>
              </div>
              <Button onClick={() => handleSync('location')} disabled={isLoading !== null} size="sm">
                {isLoading === 'location' ? 'Syncing...' : 'Sync Locations'}
              </Button>
            </div>
          </div>

          {/* Trade-in Section */}
          <div className="border-t pt-4">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h4 className="text-sm font-medium text-gray-900">Sync Trade-in</h4>
                <p className="text-xs text-gray-500 mt-1">Sync the trade-in entry of every device with a base price (Trade-in screen)</p>
              </div>
              <Button onClick={() => handleSync('trade_in')} disabled={isLoading !== null} size="sm">
                {isLoading === 'trade_in' ? 'Syncing...' : 'Sync Trade-in'}
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

