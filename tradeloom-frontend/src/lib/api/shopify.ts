import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type { ShopifyConfigUpdate, ShopifyProductCountQuery } from '@/types';

// ==================== Shopify-Specific API ====================

export const shopifyApi = {
  // Images Tradeloom uploaded to Shopify Files that no record uses any more
  getUnusedImageFiles: (token: string, connectionId: string) =>
    fetchParsed(
      Contracts.UnusedImageFilesSchema,
      `/integrations/shopify/${connectionId}/unused-image-files`,
      { token }
    ),

  // Deletes the chosen files from Shopify (only those still unused; up to 100 per call)
  deleteUnusedImageFiles: (token: string, connectionId: string, ids: string[]) =>
    fetchParsed(
      Contracts.DeleteUnusedImageFilesResultSchema,
      `/integrations/shopify/${connectionId}/unused-image-files/delete`,
      { method: 'POST', token, body: JSON.stringify({ ids }) }
    ),

  // Store entries whose template is not the one their type's sync target config names (reads the store)
  getTemplateCheck: (token: string, connectionId: string) =>
    fetchParsed(
      Contracts.TemplateCheckSchema,
      `/integrations/shopify/${connectionId}/template-check`,
      { token }
    ),

  // The published theme's templates a sync target config can name (reads the theme)
  getThemeTemplates: (token: string, connectionId: string) =>
    fetchParsed(
      Contracts.ThemeTemplatesSchema,
      `/integrations/shopify/${connectionId}/theme-templates`,
      { token }
    ),

  // Get available sales channels from Shopify store
  getSalesChannels: (token: string, connectionId: string) =>
    fetchParsed(
      z.array(Contracts.ShopifySalesChannelSchema),
      `/integrations/shopify/${connectionId}/sales-channels`,
      { token }
    ),

  // Get current Shopify configuration for a connection
  getConfig: (token: string, connectionId: string) =>
    fetchParsed(
      Contracts.ShopifyConfigSchema,
      `/integrations/shopify/${connectionId}/config`,
      { token }
    ),

  // Update Shopify configuration for a connection
  updateConfig: (token: string, connectionId: string, data: ShopifyConfigUpdate) =>
    fetchParsed(
      Contracts.ShopifyConfigSchema,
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
    fetchParsed(
      Contracts.ShopifyPublishResultSchema,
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
    fetchParsed(
      z.null(),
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
    fetchParsed(
      Contracts.ShopifyBulkPublishResultSchema,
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
    fetchParsed(
      Contracts.CollectionPublicationStatusSchema,
      `/integrations/shopify/${connectionId}/collection/${syncResourceId}/publication-status`,
      { token }
    ),

  getMenu: (token: string, handle: string) =>
    fetchParsed(
      Contracts.ShopifyMenuSchema.nullable(),
      `/integrations/shopify/menu?handle=${encodeURIComponent(handle)}`,
      { token }
    ),

  syncMenu: (
    token: string,
    data: z.input<typeof Contracts.SyncMenuBodySchema>
  ) =>
    fetchParsed(
      Contracts.MenuSyncResultSchema,
      `/integrations/shopify/menu-sync`,
      { token, method: 'POST', body: JSON.stringify(data) }
    ),

  // What syncMenu with the same body would change; nothing is written
  previewMenu: (
    token: string,
    data: z.input<typeof Contracts.SyncMenuBodySchema>
  ) =>
    fetchParsed(
      Contracts.MenuSyncPreviewSchema,
      `/integrations/shopify/menu-sync/preview`,
      { token, method: 'POST', body: JSON.stringify(data) }
    ),

  // Active products in the store with a tag and/or product type
  productCount: (token: string, query: ShopifyProductCountQuery) =>
    fetchParsed(
      Contracts.ShopifyProductCountSchema,
      `/integrations/shopify/product-count${toQueryString(query)}`,
      { token }
    ),
};
