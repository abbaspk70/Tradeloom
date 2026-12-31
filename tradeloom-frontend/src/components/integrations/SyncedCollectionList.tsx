'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'use-intl';
import { useIntegrationLabels } from './use-integration-labels';
import { Card, Button, Pagination } from '@/components/legacy';
import { shopifyApi, syncResourceApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import type {
  PageMeta,
  ShopifyCollectionPublicationStatus,
  ShopifySalesChannel,
  SyncResourceListItem,
} from '@/types';

interface SyncedCollectionListProps {
  connectionId: string;
}

interface CollectionWithStatus extends SyncResourceListItem {
  publicationStatus?: ShopifyCollectionPublicationStatus;
  isLoadingStatus?: boolean;
}

export function SyncedCollectionList({ connectionId }: SyncedCollectionListProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrationStore.collections');
  const labels = useIntegrationLabels();
  const [collections, setCollections] = useState<CollectionWithStatus[]>([]);
  const [channels, setChannels] = useState<ShopifySalesChannel[]>([]);
  const [page, setPage] = useState(1);
  const [pageMeta, setPageMeta] = useState<PageMeta | null>(null);
  const [isBulkPublishing, setIsBulkPublishing] = useState(false);
  const [publishingIds, setPublishingIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Loading until the current page (or a reload) has answered
  const [reloadCount, setReloadCount] = useState(0);
  const requestKey = `${page}:${reloadCount}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    // A slow answer for an older page must not overwrite a newer one
    let cancelled = false;
    Promise.all([
      syncResourceApi.getPage(token, {
        page,
        provider: 'shopify',
        targetType: 'collection',
        syncStatus: 'synced',
      }),
      shopifyApi.getSalesChannels(token, connectionId),
    ])
      .then(([syncResources, channelsResult]) => {
        if (cancelled) return;
        setCollections(syncResources.data);
        setPageMeta(syncResources.meta);
        setChannels(channelsResult);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t('loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, connectionId, page, requestKey, t]);

  const loadPublicationStatus = async (syncResourceId: string) => {
    const token = getToken();
    if (!token) return;

    setCollections((prev) =>
      prev.map((c) =>
        c.id === syncResourceId ? { ...c, isLoadingStatus: true } : c
      )
    );

    try {
      const status = await shopifyApi.getCollectionPublicationStatus(
        token,
        connectionId,
        syncResourceId
      );

      setCollections((prev) =>
        prev.map((c) =>
          c.id === syncResourceId
            ? { ...c, publicationStatus: status, isLoadingStatus: false }
            : c
        )
      );
    } catch {
      setCollections((prev) =>
        prev.map((c) =>
          c.id === syncResourceId ? { ...c, isLoadingStatus: false } : c
        )
      );
    }
  };

  const handlePublish = async (syncResourceId: string) => {
    const token = getToken();
    if (!token) return;

    setPublishingIds((prev) => new Set(prev).add(syncResourceId));
    setError(null);
    setSuccessMessage(null);

    try {
      const result = await shopifyApi.publishCollection(
        token,
        connectionId,
        syncResourceId
      );

      if (result.errors.length > 0) {
        setError(t('publishErrors', { errors: result.errors.join(', ') }));
      } else {
        setSuccessMessage(t('published', { count: result.published.length }));
        // Reload status
        await loadPublicationStatus(syncResourceId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('publishFailed'));
    } finally {
      setPublishingIds((prev) => {
        const next = new Set(prev);
        next.delete(syncResourceId);
        return next;
      });
    }
  };

  const handleBulkPublish = async () => {
    const token = getToken();
    if (!token) return;

    setIsBulkPublishing(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const result = await shopifyApi.bulkPublishCollections(token, connectionId);

      if (result.failed > 0) {
        setError(t('bulkPartly', { succeeded: result.succeeded, failed: result.failed }));
      } else {
        setSuccessMessage(t('bulkDone', { count: result.succeeded }));
      }

      // Reload all data
      setReloadCount((count) => count + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('bulkFailed'));
    } finally {
      setIsBulkPublishing(false);
    }
  };

  const getChannelName = (channelId: string): string => {
    const channel = channels.find((ch) => ch.id === channelId);
    return channel?.name || channelId;
  };

  if (isLoading) {
    return (
      <Card>
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-gray-200 rounded w-1/3"></div>
          <div className="h-12 bg-gray-200 rounded"></div>
          <div className="h-12 bg-gray-200 rounded"></div>
          <div className="h-12 bg-gray-200 rounded"></div>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg">
          {successMessage}
        </div>
      )}

      <Card>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-medium text-gray-900">{t('title')}</h2>
              <p className="text-sm text-gray-500 mt-1">
                {t('count', { count: pageMeta?.total ?? 0 })}
              </p>
            </div>
            {collections.length > 0 && (
              <Button onClick={handleBulkPublish} disabled={isBulkPublishing}>
                {isBulkPublishing ? t('publishing') : t('publishAll')}
              </Button>
            )}
          </div>

          {collections.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <p>{t('none')}</p>
              <p className="text-sm mt-1">{t('noneHint')}</p>
            </div>
          ) : (
            <div className="border rounded-lg divide-y divide-gray-200">
              <div className="bg-gray-50 px-4 py-3 grid grid-cols-12 gap-4 text-xs font-medium text-gray-500 uppercase tracking-wider">
                <div className="col-span-4">{t('colCollection')}</div>
                <div className="col-span-3">{t('colExternalId')}</div>
                <div className="col-span-3">{t('colPublished')}</div>
                <div className="col-span-2 text-right">{t('colActions')}</div>
              </div>

              {collections.map((collection) => (
                <div
                  key={collection.id}
                  className="px-4 py-3 grid grid-cols-12 gap-4 items-center hover:bg-gray-50"
                >
                  <div className="col-span-4">
                    <p className="font-medium text-gray-900 truncate">
                      {collection.resourceName || collection.externalHandle || collection.resourceId}
                    </p>
                    <p className="text-sm text-gray-500">
                      {labels.resourceType(collection.resourceType)}
                      {collection.externalHandle && ` · /${collection.externalHandle}`}
                    </p>
                  </div>

                  <div className="col-span-3">
                    <code className="text-xs bg-gray-100 px-2 py-1 rounded text-gray-600 truncate block">
                      {collection.externalId?.split('/').pop() || '–'}
                    </code>
                  </div>

                  <div className="col-span-3">
                    {collection.isLoadingStatus ? (
                      <span className="text-sm text-gray-500">{t('loading')}</span>
                    ) : collection.publicationStatus ? (
                      <div className="space-y-1">
                        {collection.publicationStatus.publishedToChannels.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {collection.publicationStatus.publishedToChannels.map((chId) => (
                              <span
                                key={chId}
                                className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800"
                              >
                                {getChannelName(chId)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-sm text-gray-500">{t('notPublished')}</span>
                        )}
                      </div>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => loadPublicationStatus(collection.id)}
                      >
                        {t('check')}
                      </Button>
                    )}
                  </div>

                  <div className="col-span-2 text-right">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handlePublish(collection.id)}
                      disabled={publishingIds.has(collection.id)}
                    >
                      {publishingIds.has(collection.id) ? t('publishing') : t('publish')}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {pageMeta && <Pagination meta={pageMeta} onPageChange={setPage} disabled={isLoading} />}
        </div>
      </Card>
    </div>
  );
}
