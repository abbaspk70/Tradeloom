'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'use-intl';
import { Card, Button, Modal, Pagination } from '@/components/legacy';
import { useAuth } from '@/contexts/AuthContext';
import {
  syncResourceApi,
  manualUnsyncApi,
  externalConnectionApi,
  UnsyncResponse,
  BulkUnsyncResponse,
} from '@/lib/api';
import type {
  ExternalConnection,
  IntegrationProvider,
  PageMeta,
  SyncResourceListItem,
  SyncStatus,
} from '@/types';

interface ManualUnsyncProps {
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

type ResourceType = 'entity' | 'node' | 'service' | 'location' | 'trade_in';

// The statuses the filter offers
const STATUS_FILTERS: SyncStatus[] = ['synced', 'pending', 'failed', 'deleted', 'delete_failed', 'skipped'];

const providerName = (provider: string) => provider.charAt(0).toUpperCase() + provider.slice(1);

const STATUS_COLORS: Record<string, string> = {
  synced: 'bg-green-100 text-green-800',
  pending: 'bg-yellow-100 text-yellow-800',
  syncing: 'bg-blue-100 text-blue-800',
  failed: 'bg-red-100 text-red-800',
  deleted: 'bg-gray-100 text-gray-800',
  unsyncing: 'bg-orange-100 text-orange-800',
  skipped: 'bg-gray-100 text-gray-600',
  delete_failed: 'bg-red-100 text-red-800',
};

export function ManualUnsync({ onError, onSuccess }: ManualUnsyncProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrations.unsync');
  const tIntegrations = useTranslations('integrations');
  const groupLabel = (type: string) =>
    tIntegrations.has(`resourceGroups.${type}` as never) ? tIntegrations(`resourceGroups.${type}` as never) : type;
  const typeLabel = (type: string) =>
    tIntegrations.has(`resourceTypes.${type}` as never) ? tIntegrations(`resourceTypes.${type}` as never) : type;
  const statusLabel = (status: string) =>
    tIntegrations.has(`syncStatus.${status}` as never) ? tIntegrations(`syncStatus.${status}` as never) : status;

  // Data
  const [syncResources, setSyncResources] = useState<SyncResourceListItem[]>([]);
  const [pageMeta, setPageMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  const [connections, setConnections] = useState<ExternalConnection[]>([]);

  // Filters
  const [filterResourceType, setFilterResourceType] = useState<string>('');
  const [filterProvider, setFilterProvider] = useState<IntegrationProvider | ''>('');
  const [filterStatus, setFilterStatus] = useState<SyncStatus | ''>('synced'); // Default to synced

  // Selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Unsync modal
  const [showUnsyncModal, setShowUnsyncModal] = useState(false);
  const [unsyncTarget, setUnsyncTarget] = useState<SyncResourceListItem | null>(null);
  const [deleteFromProvider, setDeleteFromProvider] = useState(true);
  const [isUnsyncing, setIsUnsyncing] = useState(false);

  // Clear all sync records modal
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearResourceType, setClearResourceType] = useState<ResourceType>('entity');
  const [clearProvider, setClearProvider] = useState<IntegrationProvider | ''>('');
  const [isClearing, setIsClearing] = useState(false);

  // Loading until the current query (page, filters, reloads) has answered
  const [reloadCount, setReloadCount] = useState(0);
  const requestKey = JSON.stringify([page, filterProvider, filterStatus, filterResourceType, reloadCount]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const isLoading = loadedKey !== requestKey;
  const reload = () => setReloadCount((count) => count + 1);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    // A slow answer for an older query must not overwrite a newer one
    let cancelled = false;
    Promise.all([
      syncResourceApi.getPage(token, {
        page,
        provider: filterProvider || undefined,
        syncStatus: filterStatus || undefined,
        resourceType: filterResourceType || undefined,
      }),
      externalConnectionApi.getAll(token),
    ])
      .then(([resourcesData, connectionsData]) => {
        if (cancelled) return;
        setSyncResources(resourcesData.data);
        setPageMeta(resourcesData.meta);
        setSelectedIds(new Set());
        setConnections(connectionsData);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : t('loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, page, filterProvider, filterStatus, filterResourceType, onError, requestKey, t]);

  // All filters run server-side; this is the current page
  const filteredResources = syncResources;

  // Group by resource type
  const groupedResources = filteredResources.reduce((acc, r) => {
    const type = r.resourceType as ResourceType;
    if (!acc[type]) acc[type] = [];
    acc[type].push(r);
    return acc;
  }, {} as Record<ResourceType, SyncResourceListItem[]>);

  // Selection handlers
  const toggleSelection = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const selectAll = () => {
    setSelectedIds(new Set(filteredResources.map((r) => r.id)));
  };

  const selectNone = () => {
    setSelectedIds(new Set());
  };

  // Open unsync modal for single resource
  const openUnsyncModal = (resource: SyncResourceListItem) => {
    setUnsyncTarget(resource);
    setDeleteFromProvider(true);
    setShowUnsyncModal(true);
  };

  // Open unsync modal for bulk
  const openBulkUnsyncModal = () => {
    setUnsyncTarget(null);
    setDeleteFromProvider(true);
    setShowUnsyncModal(true);
  };

  // Perform unsync
  const handleUnsync = async () => {
    const token = getToken();
    if (!token) return;

    setIsUnsyncing(true);
    try {
      if (unsyncTarget) {
        // Single resource unsync
        const resourceType = unsyncTarget.resourceType as ResourceType;
        let result: Pick<UnsyncResponse, 'success'>;

        switch (resourceType) {
          case 'entity':
            result = await manualUnsyncApi.unsyncEntity(token, unsyncTarget.resourceId, { deleteFromProvider });
            break;
          case 'node':
            result = await manualUnsyncApi.unsyncNode(token, unsyncTarget.resourceId, { deleteFromProvider });
            break;
          case 'service':
            result = await manualUnsyncApi.unsyncService(token, unsyncTarget.resourceId, { deleteFromProvider });
            break;
          case 'location':
          case 'trade_in': {
            // No single-record route: the bulk one with one id
            const bulk = await manualUnsyncApi.unsyncBulk(token, {
              resourceType,
              resourceIds: [unsyncTarget.resourceId],
              deleteFromProvider,
            });
            result = { success: bulk.failed === 0 };
            break;
          }
          default:
            throw new Error(`Unknown resource type: ${resourceType}`);
        }

        if (result.success) onSuccess(t('oneDone'));
        else onError(t('oneFailed'));
      } else {
        // Bulk unsync
        const selectedResources = filteredResources.filter((r) => selectedIds.has(r.id));

        // Group by resource type for bulk operations
        const byType = selectedResources.reduce((acc, r) => {
          const type = r.resourceType as ResourceType;
          if (!acc[type]) acc[type] = [];
          acc[type].push(r.resourceId);
          return acc;
        }, {} as Record<ResourceType, string[]>);

        const results: BulkUnsyncResponse[] = [];
        for (const [type, ids] of Object.entries(byType)) {
          const result = await manualUnsyncApi.unsyncBulk(token, {
            resourceType: type as ResourceType,
            resourceIds: ids,
            deleteFromProvider,
          });
          results.push(result);
        }

        const totalSucceeded = results.reduce((sum, r) => sum + r.succeeded, 0);
        const totalFailed = results.reduce((sum, r) => sum + r.failed, 0);

        if (totalFailed > 0) {
          onSuccess(t('manyPartly', { succeeded: totalSucceeded, failed: totalFailed }));
        } else {
          onSuccess(t('manyDone', { count: totalSucceeded }));
        }

        setSelectedIds(new Set());
      }

      setShowUnsyncModal(false);
      reload(); // Refresh the list
    } catch (err) {
      onError(err instanceof Error ? err.message : t('failed'));
    } finally {
      setIsUnsyncing(false);
    }
  };

  // Handle clear all sync records by type
  const handleClearSyncRecords = async () => {
    const token = getToken();
    if (!token) return;

    setIsClearing(true);
    try {
      const result = await manualUnsyncApi.clearSyncRecordsByType(token, {
        resourceType: clearResourceType,
        provider: clearProvider || undefined,
      });

      onSuccess(t('cleared', { count: result.cleared }));
      setShowClearModal(false);
      reload(); // Refresh the list
    } catch (err) {
      onError(err instanceof Error ? err.message : t('clearFailed'));
    } finally {
      setIsClearing(false);
    }
  };

  // Get unique providers from connections
  const providers = [...new Set(connections.map((c) => c.provider))];
  const resourceTypes: ResourceType[] = ['entity', 'node', 'service', 'location', 'trade_in'];

  return (
    <div className="space-y-6">
      <Card>
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-medium text-gray-900 mb-2">{t('title')}</h2>
            <p className="text-sm text-gray-500">{t('intro')}</p>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-4 border-t pt-4">
            <div>
              <label htmlFor="manual-unsync-resource-type" className="block text-xs font-medium text-gray-700 mb-1">{t('resourceType')}</label>
              <select id="manual-unsync-resource-type"
                value={filterResourceType}
                onChange={(e) => {
                  setFilterResourceType(e.target.value);
                  setPage(1);
                }}
                className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">{t('allTypes')}</option>
                {resourceTypes.map((type) => (
                  <option key={type} value={type}>{groupLabel(type)}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manual-unsync-provider" className="block text-xs font-medium text-gray-700 mb-1">{t('provider')}</label>
              <select id="manual-unsync-provider"
                value={filterProvider}
                onChange={(e) => {
                  setFilterProvider(e.target.value as IntegrationProvider | '');
                  setPage(1);
                }}
                className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">{t('allProviders')}</option>
                {providers.map((p) => (
                  <option key={p} value={p}>{providerName(p)}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manual-unsync-status" className="block text-xs font-medium text-gray-700 mb-1">{t('status')}</label>
              <select id="manual-unsync-status"
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value as SyncStatus | '');
                  setPage(1);
                }}
                className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">{t('allStatuses')}</option>
                {STATUS_FILTERS.map((status) => (
                  <option key={status} value={status}>{statusLabel(status)}</option>
                ))}
              </select>
            </div>

            <div className="flex-1" />

            {selectedIds.size > 0 && (
              <Button
                onClick={openBulkUnsyncModal}
                variant="danger"
                size="sm"
              >
                {t('unsyncSelected', { count: selectedIds.size })}
              </Button>
            )}
          </div>

          {/* Selection controls */}
          {filteredResources.length > 0 && (
            <div className="flex items-center gap-4 text-sm text-gray-600">
              <button type="button" onClick={selectAll} className="text-blue-600 hover:underline">
                {t('selectPage', { count: filteredResources.length })}
              </button>
              <button type="button" onClick={selectNone} className="text-blue-600 hover:underline">
                {t('selectNone')}
              </button>
              <span className="text-gray-500" aria-hidden="true">|</span>
              <span>{t('selected', { count: selectedIds.size })}</span>
            </div>
          )}

          {/* Resource List */}
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
          ) : filteredResources.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p>{t('none')}</p>
              <p className="text-sm mt-1">{t('noneHint')}</p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(groupedResources).map(([type, resources]) => (
                <div key={type} className="border-t pt-4">
                  <h4 className="text-sm font-medium text-gray-900 mb-3">
                    {groupLabel(type)} ({resources.length})
                  </h4>
                  <div className="space-y-2">
                    {resources.map((resource) => (
                      <div
                        key={resource.id}
                        className={`flex items-center gap-3 p-3 rounded-lg border ${
                          selectedIds.has(resource.id)
                            ? 'border-blue-300 bg-blue-50'
                            : 'border-gray-200 bg-white hover:bg-gray-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedIds.has(resource.id)}
                          onChange={() => toggleSelection(resource.id)}
                          aria-label={t('select', { name: resource.resourceName ?? resource.externalHandle ?? resource.resourceId })}
                          className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                        />

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-gray-900 truncate" title={resource.resourceId}>
                              {resource.resourceName ?? resource.externalHandle ?? resource.resourceId}
                            </span>
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[resource.syncStatus] || 'bg-gray-100 text-gray-800'}`}>
                              {statusLabel(resource.syncStatus)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
                            <span>{providerName(resource.provider)}</span>
                            <span className="text-gray-300">|</span>
                            <span>{resource.targetType}</span>
                            {resource.externalId && (
                              <>
                                <span className="text-gray-300">|</span>
                                <span className="truncate max-w-xs" title={resource.externalId}>
                                  {resource.externalId}
                                </span>
                              </>
                            )}
                          </div>
                          {resource.errorMessage && (
                            <p
                              className={`mt-1 text-xs truncate ${resource.syncStatus === 'synced' ? 'text-amber-700' : 'text-red-600'}`}
                              title={resource.errorMessage}
                            >
                              {resource.errorMessage}
                            </p>
                          )}
                        </div>

                        <Button
                          onClick={() => openUnsyncModal(resource)}
                          variant="secondary"
                          size="sm"
                        >
                          {t('unsync')}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {pageMeta && <Pagination meta={pageMeta} onPageChange={setPage} disabled={isLoading} />}
        </div>
      </Card>

      {/* Clear Sync Records Section */}
      <Card>
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-medium text-gray-900 mb-2">{t('clearTitle')}</h2>
            <p className="text-sm text-gray-500">
              {t.rich('clearIntro', { strong: (chunks) => <strong>{chunks}</strong> })}
            </p>
          </div>

          <div className="flex items-end gap-4">
            <div>
              <label htmlFor="manual-unsync-resource-type-2" className="block text-xs font-medium text-gray-700 mb-1">{t('resourceType')}</label>
              <select id="manual-unsync-resource-type-2"
                value={clearResourceType}
                onChange={(e) => setClearResourceType(e.target.value as ResourceType)}
                className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
              >
                {resourceTypes.map((type) => (
                  <option key={type} value={type}>{groupLabel(type)}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manual-unsync-provider-optional" className="block text-xs font-medium text-gray-700 mb-1">{t('providerOptional')}</label>
              <select id="manual-unsync-provider-optional"
                value={clearProvider}
                onChange={(e) => setClearProvider(e.target.value as IntegrationProvider | '')}
                className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">{t('allProviders')}</option>
                {providers.map((p) => (
                  <option key={p} value={p}>{providerName(p)}</option>
                ))}
              </select>
            </div>

            <Button
              onClick={() => setShowClearModal(true)}
              variant="secondary"
              size="sm"
            >
              {t('clear')}
            </Button>
          </div>
        </div>
      </Card>

      {/* Unsync Confirmation Modal */}
      <Modal
        isOpen={showUnsyncModal}
        onClose={() => setShowUnsyncModal(false)}
        title={unsyncTarget ? t('oneTitle') : t('manyTitle', { count: selectedIds.size })}
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            {unsyncTarget
              ? t.rich('confirmOne', {
                  type: typeLabel(unsyncTarget.resourceType),
                  provider: providerName(unsyncTarget.provider),
                  strong: (chunks) => <span className="font-medium">{chunks}</span>,
                })
              : t('confirmMany', { count: selectedIds.size })}
          </p>

          <div className="bg-gray-50 p-4 rounded-lg">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={deleteFromProvider}
                onChange={(e) => setDeleteFromProvider(e.target.checked)}
                className="h-4 w-4 mt-0.5 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
              />
              <div>
                <span className="text-sm font-medium text-gray-900">
                  {t('deleteFromStore')}
                </span>
                <p className="text-xs text-gray-500 mt-1">{t('deleteFromStoreHint')}</p>
              </div>
            </label>
          </div>

          {!deleteFromProvider && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <svg className="w-5 h-5 text-amber-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <p className="text-sm text-amber-800">{t('staysInStore')}</p>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button
              variant="secondary"
              onClick={() => setShowUnsyncModal(false)}
              disabled={isUnsyncing}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={handleUnsync}
              disabled={isUnsyncing}
            >
              {isUnsyncing ? t('unsyncing') : t('unsync')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Clear Sync Records Confirmation Modal */}
      <Modal
        isOpen={showClearModal}
        onClose={() => setShowClearModal(false)}
        title={t('clearTitle')}
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            {t.rich(clearProvider ? 'confirmClearFrom' : 'confirmClear', {
              type: groupLabel(clearResourceType),
              provider: clearProvider ? providerName(clearProvider) : '',
              strong: (chunks) => <span className="font-medium">{chunks}</span>,
            })}
          </p>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-start gap-2">
              <svg className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div className="text-sm text-blue-800">
                <p className="font-medium mb-1">{t('whatItDoes')}</p>
                <ul className="list-disc list-inside space-y-1 text-blue-700">
                  <li>{t('removesRecords')}</li>
                  <li>{t.rich('keepsStore', { strong: (chunks) => <strong>{chunks}</strong> })}</li>
                  <li>{t('syncsAsNew')}</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <svg className="w-5 h-5 text-amber-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <p className="text-sm text-amber-800">
              {t.rich('duplicates', { strong: (chunks) => <strong>{chunks}</strong> })}
            </p>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button
              variant="secondary"
              onClick={() => setShowClearModal(false)}
              disabled={isClearing}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={handleClearSyncRecords}
              disabled={isClearing}
            >
              {isClearing ? t('clearing') : t('clearRecords')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
