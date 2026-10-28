'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, Button } from '@/components/ui';
import {
  syncTargetConfigApi,
  providerMetadataApi,
  resourceTypeApi,
  ApiError,
  type ProviderMetadataResponse,
  type ResourceTypeResponse,
  type TargetTypeResponse,
  type ResourceTypeKeyResponse,
} from '@/lib/api';
import type { SyncTargetConfig, CreateSyncTargetConfigData } from '@/types';

interface SyncTargetConfigListProps {
  provider?: string;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

export function SyncTargetConfigList({ provider: filterProvider, onError, onSuccess }: SyncTargetConfigListProps) {
  const { getToken } = useAuth();
  const [configs, setConfigs] = useState<SyncTargetConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingConfig, setEditingConfig] = useState<SyncTargetConfig | null>(null);

  // Dropdown data
  const [providers, setProviders] = useState<ProviderMetadataResponse[]>([]);
  const [resourceTypes, setResourceTypes] = useState<ResourceTypeResponse[]>([]);
  const [targetTypes, setTargetTypes] = useState<TargetTypeResponse[]>([]);
  const [resourceTypeKeys, setResourceTypeKeys] = useState<ResourceTypeKeyResponse[]>([]);

  // Form state
  const [formData, setFormData] = useState<CreateSyncTargetConfigData>({
    provider: 'shopify',
    resourceType: '',
    resourceTypeKey: '',
    targetType: '',
    templateSuffix: null,
  });

  const fetchConfigs = useCallback(async () => {
    const token = getToken();
    if (!token) return;

    setIsLoading(true);
    try {
      const data = await syncTargetConfigApi.getAll(token, filterProvider);
      setConfigs(data);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Failed to load sync target configs');
    } finally {
      setIsLoading(false);
    }
  }, [getToken, onError, filterProvider]);

  const fetchDropdownData = useCallback(async () => {
    const token = getToken();
    if (!token) return;

    try {
      const [providerData, resourceTypeData] = await Promise.all([
        providerMetadataApi.getAllProviders(token),
        resourceTypeApi.getAll(token),
      ]);
      setProviders(providerData);
      setResourceTypes(resourceTypeData);
    } catch (err) {
      console.error('Failed to load dropdown data:', err);
    }
  }, [getToken]);

  const fetchTargetTypes = useCallback(async (provider: string) => {
    const token = getToken();
    if (!token || !provider) return;

    try {
      const data = await providerMetadataApi.getTargetTypes(token, provider);
      setTargetTypes(data);
    } catch (err) {
      console.error('Failed to load target types:', err);
    }
  }, [getToken]);

  const fetchResourceTypeKeys = useCallback(async (resourceType: string) => {
    const token = getToken();
    if (!token || !resourceType) {
      setResourceTypeKeys([]);
      return;
    }

    try {
      const data = await resourceTypeApi.getKeys(token, resourceType);
      setResourceTypeKeys(data);
    } catch (err) {
      console.error('Failed to load resource type keys:', err);
      setResourceTypeKeys([]);
    }
  }, [getToken]);

  useEffect(() => {
    fetchConfigs();
    fetchDropdownData();
  }, [fetchConfigs, fetchDropdownData]);

  useEffect(() => {
    if (formData.provider) {
      fetchTargetTypes(formData.provider);
    }
  }, [formData.provider, fetchTargetTypes]);

  useEffect(() => {
    if (formData.resourceType) {
      fetchResourceTypeKeys(formData.resourceType);
    } else {
      setResourceTypeKeys([]);
    }
  }, [formData.resourceType, fetchResourceTypeKeys]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;

    try {
      if (editingConfig) {
        await syncTargetConfigApi.update(token, editingConfig.id, {
          targetType: formData.targetType,
          templateSuffix: formData.templateSuffix,
        });
        onSuccess('Sync target config updated');
      } else {
        await syncTargetConfigApi.create(token, formData);
        onSuccess('Sync target config created');
      }
      resetForm();
      fetchConfigs();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Failed to save sync target config');
    }
  };

  const handleDelete = async (id: string) => {
    const token = getToken();
    if (!token) return;

    if (!confirm('Are you sure you want to delete this config?')) return;

    try {
      await syncTargetConfigApi.delete(token, id);
      onSuccess('Sync target config deleted');
      fetchConfigs();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Failed to delete sync target config');
    }
  };

  const resetForm = () => {
    setIsFormOpen(false);
    setEditingConfig(null);
    setFormData({
      provider: 'shopify',
      resourceType: '',
      resourceTypeKey: '',
      targetType: '',
      templateSuffix: null,
    });
  };

  const openEditForm = (config: SyncTargetConfig) => {
    setEditingConfig(config);
    setFormData({
      provider: config.provider,
      resourceType: config.resourceType,
      resourceTypeKey: config.resourceTypeKey,
      targetType: config.targetType,
      templateSuffix: config.templateSuffix,
    });
    setIsFormOpen(true);
  };

  const providerLabels: Record<string, string> = {
    shopify: 'Shopify',
    woocommerce: 'WooCommerce',
    magento: 'Magento',
    bigcommerce: 'BigCommerce',
  };

  if (isLoading) {
    return (
      <Card className="animate-pulse">
        <div className="h-4 bg-gray-200 rounded w-3/4 mb-3"></div>
        <div className="h-3 bg-gray-200 rounded w-1/2"></div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Add Button */}
      <div className="flex justify-end">
        <Button onClick={() => { resetForm(); setIsFormOpen(true); }}>
          Add Config
        </Button>
      </div>

      {/* Form Modal */}
      {isFormOpen && (
        <Card className="border-2 border-blue-200">
          <form onSubmit={handleSubmit} className="space-y-4">
            <h3 className="text-lg font-medium">
              {editingConfig ? 'Edit' : 'Add'} Sync Target Config
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Provider</label>
                <select
                  value={formData.provider}
                  onChange={(e) => setFormData({ ...formData, provider: e.target.value as 'shopify' })}
                  disabled={!!editingConfig}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm disabled:bg-gray-100"
                >
                  {providers.map((p) => (
                    <option key={p.key} value={p.key}>{p.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Resource Type</label>
                <select
                  value={formData.resourceType}
                  onChange={(e) => setFormData({ ...formData, resourceType: e.target.value, resourceTypeKey: '' })}
                  disabled={!!editingConfig}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm disabled:bg-gray-100"
                >
                  <option value="">Select...</option>
                  {resourceTypes.map((rt) => (
                    <option key={rt.key} value={rt.key}>{rt.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Resource Type Key</label>
                <select
                  value={formData.resourceTypeKey}
                  onChange={(e) => setFormData({ ...formData, resourceTypeKey: e.target.value })}
                  disabled={!!editingConfig || !formData.resourceType}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm disabled:bg-gray-100"
                >
                  <option value="">Select...</option>
                  {resourceTypeKeys.map((rtk) => (
                    <option key={rtk.key} value={rtk.key}>{rtk.label}</option>
                  ))}
                </select>
                {formData.resourceType && resourceTypeKeys.length === 0 && (
                  <p className="text-xs text-gray-500 mt-1">No keys available for this resource type</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Target Type</label>
                <select
                  value={formData.targetType}
                  onChange={(e) => setFormData({ ...formData, targetType: e.target.value })}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
                >
                  <option value="">Select...</option>
                  {targetTypes.map((tt) => (
                    <option key={tt.key} value={tt.key}>{tt.label}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Template Suffix (optional)</label>
                <input
                  type="text"
                  value={formData.templateSuffix || ''}
                  onChange={(e) => setFormData({ ...formData, templateSuffix: e.target.value || null })}
                  placeholder="e.g., custom-template"
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={resetForm}>
                Cancel
              </Button>
              <Button type="submit">
                {editingConfig ? 'Update' : 'Create'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Table */}
      {configs.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-gray-500">No sync target configs yet</p>
          <p className="text-sm text-gray-400 mt-1">Add a config to map resource types to target types</p>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Provider</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Resource Type</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Resource Type Key</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Target Type</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Template Suffix</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {configs.map((config) => (
                  <tr key={config.id}>
                    <td className="px-4 py-3 text-sm text-gray-900">{providerLabels[config.provider] || config.provider}</td>
                    <td className="px-4 py-3 text-sm text-gray-900">{config.resourceType}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 font-mono">{config.resourceTypeKey}</td>
                    <td className="px-4 py-3 text-sm text-gray-900">{config.targetType}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">{config.templateSuffix || '-'}</td>
                    <td className="px-4 py-3 text-sm text-right">
                      <Button variant="secondary" size="sm" onClick={() => openEditForm(config)} className="mr-2">
                        Edit
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="text-red-600 hover:text-red-700"
                        onClick={() => handleDelete(config.id)}
                      >
                        Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
