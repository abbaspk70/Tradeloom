import { fetchApi } from './client';
import type {
  ShopifySalesChannel,
  ShopifyConfig,
  ShopifyConfigUpdate,
  ShopifyPublishResult,
  ShopifyBulkPublishResult,
  ShopifyCollectionPublicationStatus,
  ShopifyMenu,
} from '@/types';

// ==================== Shopify-Specific API ====================

export const shopifyApi = {
  // Get available sales channels from Shopify store
  getSalesChannels: (token: string, connectionId: string) =>
    fetchApi<ShopifySalesChannel[]>(
      `/integrations/shopify/${connectionId}/sales-channels`,
      { token }
    ),

  // Get current Shopify configuration for a connection
  getConfig: (token: string, connectionId: string) =>
    fetchApi<ShopifyConfig>(
      `/integrations/shopify/${connectionId}/config`,
      { token }
    ),

  // Update Shopify configuration for a connection
  updateConfig: (token: string, connectionId: string, data: ShopifyConfigUpdate) =>
    fetchApi<ShopifyConfig>(
      `/integrations/shopify/${connectionId}/config`,
      { method: 'PUT', token, body: JSON.stringify(data) }
    ),

  // Publish a single collection to sales channels
  publishCollection: (
    token: string,
    connectionId: string,
    syncResourceId: string,
    publicationIds?: string[]
  ) =>
    fetchApi<ShopifyPublishResult>(
      `/integrations/shopify/${connectionId}/publish`,
      {
        method: 'POST',
        token,
        body: JSON.stringify({ syncResourceId, publicationIds }),
      }
    ),

  // Unpublish a collection from sales channels
  unpublishCollection: (
    token: string,
    connectionId: string,
    syncResourceId: string,
    publicationIds: string[]
  ) =>
    fetchApi<void>(
      `/integrations/shopify/${connectionId}/unpublish`,
      {
        method: 'POST',
        token,
        body: JSON.stringify({ syncResourceId, publicationIds }),
      }
    ),

  // Bulk publish all synced collections to configured channels
  bulkPublishCollections: (
    token: string,
    connectionId: string,
    syncResourceIds?: string[]
  ) =>
    fetchApi<ShopifyBulkPublishResult>(
      `/integrations/shopify/${connectionId}/bulk-publish`,
      {
        method: 'POST',
        token,
        body: JSON.stringify({ syncResourceIds }),
      }
    ),

  // Get publication status for a collection
  getCollectionPublicationStatus: (
    token: string,
    connectionId: string,
    syncResourceId: string
  ) =>
    fetchApi<ShopifyCollectionPublicationStatus>(
      `/integrations/shopify/${connectionId}/collection/${syncResourceId}/publication-status`,
      { token }
    ),

  getMenu: (token: string, handle: string) =>
    fetchApi<ShopifyMenu | null>(
      `/integrations/shopify/menu?handle=${encodeURIComponent(handle)}`,
      { token }
    ),

  syncMenu: (
    token: string,
    data: { menuHandle: string; menuTitle: string; nodeGroupId?: string; titleField?: string }
  ) =>
    fetchApi<{ success: boolean; message: string; menuId?: string; itemCount: number; skippedCount: number }>(
      `/integrations/shopify/menu-sync`,
      { token, method: 'POST', body: JSON.stringify(data) }
    ),
};
