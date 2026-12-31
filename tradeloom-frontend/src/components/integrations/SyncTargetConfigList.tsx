'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { useIntegrationLabels } from './use-integration-labels';
import { useAuth } from '@/contexts/AuthContext';
import { Card, Button } from '@/components/legacy';
import {
  syncTargetConfigApi,
  providerMetadataApi,
  resourceTypeApi,
  shopifyApi,
  ApiError,
  type ProviderMetadataResponse,
  type ResourceTypeResponse,
  type TargetTypeResponse,
  type ResourceTypeKeyResponse,
} from '@/lib/api';
import type { SyncTargetConfig, CreateSyncTargetConfigData } from '@/types';
import type { ThemeTemplates } from '@tradeloom/contracts';
import { suffixInTheme, templatesForConfig } from '@/lib/theme-templates';

// The template select's choice that switches to typing a name
const OTHER_TEMPLATE = '__other__';

interface SyncTargetConfigListProps {
  provider?: string;
  // The Shopify connection whose published theme lists the templates to choose from
  connectionId?: string;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

export function SyncTargetConfigList({ provider: filterProvider, connectionId, onError, onSuccess }: SyncTargetConfigListProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrationMappings.targetConfigs');
  const labels = useIntegrationLabels();
  const [configs, setConfigs] = useState<SyncTargetConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingConfig, setEditingConfig] = useState<SyncTargetConfig | null>(null);

  // Dropdown data
  const [providers, setProviders] = useState<ProviderMetadataResponse[]>([]);
  const [resourceTypes, setResourceTypes] = useState<ResourceTypeResponse[]>([]);
  const [targetTypes, setTargetTypes] = useState<TargetTypeResponse[]>([]);
  // Keys of the resource type they were loaded for; none shown for another type
  const [loadedKeys, setLoadedKeys] = useState<{ resourceType: string; keys: ResourceTypeKeyResponse[] }>({
    resourceType: '',
    keys: [],
  });

  // Form state
  const [formData, setFormData] = useState<CreateSyncTargetConfigData>({
    provider: 'shopify',
    resourceType: '',
    resourceTypeKey: '',
    targetType: '',
    templateSuffix: null,
  });

  // The published theme's templates (null until read, or without a connection)
  const [theme, setTheme] = useState<ThemeTemplates | null>(null);
  const [isTypingSuffix, setIsTypingSuffix] = useState(false);

  const resourceTypeKeys = loadedKeys.resourceType === formData.resourceType ? loadedKeys.keys : [];

  // Sets state only when the answer arrives
  const requestConfigs = useCallback(
    (token: string) =>
      syncTargetConfigApi
        .getAll(token, filterProvider)
        .then(setConfigs)
        .catch((err: unknown) => onError(err instanceof ApiError ? err.message : t('loadFailed')))
        .finally(() => setIsLoading(false)),
    [onError, filterProvider, t],
  );

  const fetchConfigs = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setIsLoading(true);
    await requestConfigs(token);
  }, [getToken, requestConfigs]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    requestConfigs(token);
    Promise.all([providerMetadataApi.getAllProviders(token), resourceTypeApi.getAll(token)])
      .then(([providerData, resourceTypeData]) => {
        setProviders(providerData);
        setResourceTypes(resourceTypeData);
      })
      .catch((err: unknown) => console.error('Failed to load dropdown data:', err));
  }, [getToken, requestConfigs]);

  useEffect(() => {
    const token = getToken();
    if (!token || !connectionId) return;
    let cancelled = false;
    shopifyApi
      .getThemeTemplates(token, connectionId)
      .then((data) => {
        if (!cancelled) setTheme(data);
      })
      .catch((err: unknown) => console.error('Failed to load theme templates:', err));
    return () => {
      cancelled = true;
    };
  }, [getToken, connectionId]);

  useEffect(() => {
    const token = getToken();
    if (!token || !formData.provider) return;
    providerMetadataApi
      .getTargetTypes(token, formData.provider)
      .then(setTargetTypes)
      .catch((err: unknown) => console.error('Failed to load target types:', err));
  }, [getToken, formData.provider]);

  useEffect(() => {
    const token = getToken();
    const resourceType = formData.resourceType;
    if (!token || !resourceType) return;
    resourceTypeApi
      .getKeys(token, resourceType)
      .then((keys) => setLoadedKeys({ resourceType, keys }))
      .catch((err: unknown) => {
        console.error('Failed to load resource type keys:', err);
        setLoadedKeys({ resourceType, keys: [] });
      });
  }, [getToken, formData.resourceType]);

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
        onSuccess(t('updated'));
      } else {
        await syncTargetConfigApi.create(token, formData);
        onSuccess(t('created'));
      }
      resetForm();
      fetchConfigs();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : t('saveFailed'));
    }
  };

  const handleDelete = async (id: string, key: string) => {
    const token = getToken();
    if (!token) return;

    if (!confirm(t('confirmDelete', { key }))) return;

    try {
      await syncTargetConfigApi.delete(token, id);
      onSuccess(t('deleted'));
      fetchConfigs();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : t('deleteFailed'));
    }
  };

  const resetForm = () => {
    setIsFormOpen(false);
    setIsTypingSuffix(false);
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
    setIsTypingSuffix(false);
    setFormData({
      provider: config.provider,
      resourceType: config.resourceType,
      resourceTypeKey: config.resourceTypeKey,
      targetType: config.targetType,
      templateSuffix: config.templateSuffix,
    });
    setIsFormOpen(true);
  };

  // The theme's templates for the form's resource and target type; a select when the
  // stored suffix is one of them (or empty), else the name is typed
  const offeredTemplates =
    theme && !theme.unavailableReason ? templatesForConfig(theme, formData.resourceType, formData.targetType) : [];
  const suffixListed =
    !formData.templateSuffix || offeredTemplates.some((template) => template.suffix === formData.templateSuffix);
  const showTemplateSelect = offeredTemplates.length > 0 && suffixListed && !isTypingSuffix;
  const formSuffixInTheme = suffixInTheme(theme, formData);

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
          {t('add')}
        </Button>
      </div>

      {/* Form Modal */}
      {isFormOpen && (
        <Card className="border-2 border-blue-200">
          <form onSubmit={handleSubmit} className="space-y-4">
            <h3 className="text-lg font-medium">
              {editingConfig ? t('edit') : t('new')}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sync-target-config-list-provider" className="block text-sm font-medium text-gray-700 mb-1">{t('provider')}</label>
                <select id="sync-target-config-list-provider"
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
                <label htmlFor="sync-target-config-list-resource-type" className="block text-sm font-medium text-gray-700 mb-1">{t('resourceType')}</label>
                <select id="sync-target-config-list-resource-type"
                  value={formData.resourceType}
                  onChange={(e) => setFormData({ ...formData, resourceType: e.target.value, resourceTypeKey: '' })}
                  disabled={!!editingConfig}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm disabled:bg-gray-100"
                >
                  <option value="">{t('choose')}</option>
                  {resourceTypes.map((rt) => (
                    <option key={rt.key} value={rt.key}>{labels.resourceType(rt.key, rt.label)}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sync-target-config-list-resource-type-key" className="block text-sm font-medium text-gray-700 mb-1">{t('resourceTypeKey')}</label>
                <select id="sync-target-config-list-resource-type-key"
                  value={formData.resourceTypeKey}
                  onChange={(e) => setFormData({ ...formData, resourceTypeKey: e.target.value })}
                  disabled={!!editingConfig || !formData.resourceType}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm disabled:bg-gray-100"
                >
                  <option value="">{t('choose')}</option>
                  {resourceTypeKeys.map((rtk) => (
                    <option key={rtk.key} value={rtk.key}>{rtk.label}</option>
                  ))}
                </select>
                {formData.resourceType && resourceTypeKeys.length === 0 && (
                  <p className="text-xs text-gray-500 mt-1">{t('noKeys')}</p>
                )}
              </div>

              <div>
                <label htmlFor="sync-target-config-list-target-type" className="block text-sm font-medium text-gray-700 mb-1">{t('targetType')}</label>
                <select id="sync-target-config-list-target-type"
                  value={formData.targetType}
                  onChange={(e) => setFormData({ ...formData, targetType: e.target.value })}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
                >
                  <option value="">{t('choose')}</option>
                  {targetTypes.map((tt) => (
                    <option key={tt.key} value={tt.key}>{labels.targetType(tt.key, tt.label)}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="sync-target-template" className="block text-sm font-medium text-gray-700 mb-1">{t('template')}</label>
                {showTemplateSelect ? (
                  <select id="sync-target-template"
                    value={formData.templateSuffix ?? ''}
                    onChange={(e) => {
                      if (e.target.value === OTHER_TEMPLATE) setIsTypingSuffix(true);
                      else setFormData({ ...formData, templateSuffix: e.target.value || null });
                    }}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
                  >
                    <option value="">{t('defaultTemplate')}</option>
                    {offeredTemplates
                      .filter((template) => template.suffix !== null)
                      .map((template) => (
                        <option key={template.filename} value={template.suffix ?? ''}>
                          {template.suffix} ({template.filename.replace(/^templates\//, '')})
                        </option>
                      ))}
                    <option value={OTHER_TEMPLATE}>{t('otherTemplate')}</option>
                  </select>
                ) : (
                  <input id="sync-target-template"
                    type="text"
                    value={formData.templateSuffix || ''}
                    onChange={(e) => setFormData({ ...formData, templateSuffix: e.target.value || null })}
                    placeholder={t('templatePlaceholder')}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
                  />
                )}
                {theme?.unavailableReason ? (
                  <p className="text-xs text-gray-500 mt-1">
                    {t.rich('noTemplateList', {
                      reason: theme.unavailableReason,
                      strong: (chunks) => <strong>{chunks}</strong>,
                    })}
                  </p>
                ) : theme && formData.resourceType && formData.targetType && offeredTemplates.length === 0 ? (
                  <p className="text-xs text-gray-500 mt-1">{t('noTemplates', { theme: theme.themeName ?? '' })}</p>
                ) : null}
                {!showTemplateSelect && offeredTemplates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsTypingSuffix(false);
                      if (!suffixListed) setFormData({ ...formData, templateSuffix: null });
                    }}
                    className="text-xs text-blue-700 hover:underline mt-1"
                  >
                    {t('chooseFromTheme')}
                  </button>
                )}
                {formSuffixInTheme === false && (
                  <p className="text-xs text-amber-700 mt-1">
                    {t('notInTheme', { theme: theme?.themeName ?? '', template: formData.templateSuffix ?? '' })}
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={resetForm}>
                {t('cancel')}
              </Button>
              <Button type="submit">
                {editingConfig ? t('save') : t('create')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Table */}
      {configs.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-gray-500">{t('none')}</p>
          <p className="text-sm text-gray-500 mt-1">{t('noneHint')}</p>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">{t('provider')}</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">{t('resourceType')}</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">{t('resourceTypeKey')}</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">{t('targetType')}</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">{t('suffix')}</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {configs.map((config) => (
                  <tr key={config.id}>
                    <td className="px-4 py-3 text-sm text-gray-900">{providerLabels[config.provider] || config.provider}</td>
                    <td className="px-4 py-3 text-sm text-gray-900">{labels.resourceType(config.resourceType)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 font-mono">{config.resourceTypeKey}</td>
                    <td className="px-4 py-3 text-sm text-gray-900">{labels.targetType(config.targetType)}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {config.templateSuffix || '–'}
                      {suffixInTheme(theme, config) === false && (
                        <span className="ml-2 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded px-1.5 py-0.5">
                          {t('missingInTheme')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-right">
                      <Button variant="secondary" size="sm" onClick={() => openEditForm(config)} className="mr-2">
                        {t('editButton')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="text-red-600 hover:text-red-700"
                        onClick={() => handleDelete(config.id, config.resourceTypeKey)}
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
      )}
    </div>
  );
}
