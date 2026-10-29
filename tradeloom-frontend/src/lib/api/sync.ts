import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchApi, fetchParsed } from './client';
import type {
  CreateSyncResourceData,
  UpdateSyncResourceData,
  CreateSyncJobData,
  UpdateSyncJobData,
  CreateIntegrationLogData,
} from '@/types';

// Sync Resource API
export const syncResourceApi = {
  getAll: (token: string, filters?: { provider?: string; syncStatus?: string }) => {
    const params = new URLSearchParams();
    if (filters?.provider) params.append('provider', filters.provider);
    if (filters?.syncStatus) params.append('syncStatus', filters.syncStatus);
    const queryString = params.toString();
    return fetchParsed(z.array(Contracts.SyncResourceResponseSchema), `/integrations/sync-resources${queryString ? `?${queryString}` : ''}`, { token });
  },

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.SyncResourceResponseSchema, `/integrations/sync-resources/${id}`, { token }),

  getByResource: (token: string, provider: string, resourceType: string, resourceId: string, targetType: string) =>
    fetchParsed(Contracts.SyncResourceResponseSchema, `/integrations/sync-resources/by-resource/${provider}/${resourceType}/${resourceId}/${targetType}`, { token }),

  create: (token: string, data: CreateSyncResourceData) =>
    fetchParsed(Contracts.SyncResourceResponseSchema, '/integrations/sync-resources', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateSyncResourceData) =>
    fetchParsed(Contracts.SyncResourceResponseSchema, `/integrations/sync-resources/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/sync-resources/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// Sync Job API
export const syncJobApi = {
  getAll: (token: string, provider?: string, status?: string) => {
    const params = new URLSearchParams();
    if (provider) params.append('provider', provider);
    if (status) params.append('status', status);
    const query = params.toString();
    return fetchParsed(z.array(Contracts.SyncJobResponseSchema), `/integrations/sync-jobs${query ? `?${query}` : ''}`, { token });
  },

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.SyncJobResponseSchema, `/integrations/sync-jobs/${id}`, { token }),

  getPending: (token: string, provider?: string) =>
    fetchParsed(z.array(Contracts.SyncJobResponseSchema), `/integrations/sync-jobs/pending${provider ? `?provider=${provider}` : ''}`, { token }),

  create: (token: string, data: CreateSyncJobData) =>
    fetchParsed(Contracts.SyncJobResponseSchema, '/integrations/sync-jobs', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateSyncJobData) =>
    fetchParsed(Contracts.SyncJobResponseSchema, `/integrations/sync-jobs/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/sync-jobs/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// Integration Log API
export const integrationLogApi = {
  getAll: (token: string, options?: { provider?: string; level?: string; limit?: number; offset?: number }) => {
    const params = new URLSearchParams();
    if (options?.provider) params.append('provider', options.provider);
    if (options?.level) params.append('level', options.level);
    if (options?.limit) params.append('limit', String(options.limit));
    if (options?.offset) params.append('offset', String(options.offset));
    const query = params.toString();
    return fetchParsed(Contracts.IntegrationLogPageResponseSchema, `/integrations/logs${query ? `?${query}` : ''}`, { token });
  },

  getByResource: (token: string, resourceType: string, resourceId: string, limit?: number) =>
    fetchParsed(z.array(Contracts.IntegrationLogResponseSchema), `/integrations/logs/by-resource/${resourceType}/${resourceId}${limit ? `?limit=${limit}` : ''}`, { token }),

  create: (token: string, data: CreateIntegrationLogData) =>
    fetchParsed(Contracts.IntegrationLogResponseSchema, '/integrations/logs', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  deleteOld: (token: string, olderThanDays: number) =>
    fetchParsed(Contracts.DeletedCountResponseSchema, `/integrations/logs/cleanup?olderThanDays=${olderThanDays}`, {
      method: 'DELETE',
      token,
    }),
};

// Queue Monitoring API
export interface QueueStats {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: boolean;
}

export interface JobInfo {
  id: string;
  name: string;
  data: Record<string, unknown>;
  progress: number;
  attemptsMade: number;
  failedReason?: string;
  timestamp: number;
  finishedOn?: number;
  processedOn?: number;
}

export const queueMonitorApi = {
  getAllStats: (token: string) =>
    fetchApi<QueueStats[]>('/integrations/queues/stats', { token }),

  getJobs: (token: string, queueName: string, options?: { type?: string; start?: number; end?: number }) => {
    const params = new URLSearchParams();
    if (options?.type) params.append('type', options.type);
    if (options?.start !== undefined) params.append('start', String(options.start));
    if (options?.end !== undefined) params.append('end', String(options.end));
    const query = params.toString();
    return fetchApi<JobInfo[]>(`/integrations/queues/${queueName}/jobs${query ? `?${query}` : ''}`, { token });
  },

  getJob: (token: string, queueName: string, jobId: string) =>
    fetchApi<JobInfo>(`/integrations/queues/${queueName}/jobs/${jobId}`, { token }),

  retryJob: (token: string, queueName: string, jobId: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/queues/${queueName}/jobs/${jobId}/retry`, {
      method: 'POST',
      token,
    }),

  retryAllFailed: (token: string, queueName: string) =>
    fetchApi<{ retriedCount: number }>(`/integrations/queues/${queueName}/retry-all`, {
      method: 'POST',
      token,
    }),

  removeJob: (token: string, queueName: string, jobId: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/queues/${queueName}/jobs/${jobId}`, {
      method: 'DELETE',
      token,
    }),

  cleanQueue: (token: string, queueName: string, status: 'completed' | 'failed', olderThanMs?: number) =>
    fetchApi<{ removed: number }>(`/integrations/queues/${queueName}/clean`, {
      method: 'POST',
      token,
      body: JSON.stringify({ status, olderThanMs }),
    }),

  pauseQueue: (token: string, queueName: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/queues/${queueName}/pause`, {
      method: 'POST',
      token,
    }),

  resumeQueue: (token: string, queueName: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/queues/${queueName}/resume`, {
      method: 'POST',
      token,
    }),

  getMyDeadLetterJobs: (token: string, options?: { start?: number; end?: number }) => {
    const params = new URLSearchParams();
    if (options?.start !== undefined) params.append('start', String(options.start));
    if (options?.end !== undefined) params.append('end', String(options.end));
    const query = params.toString();
    return fetchApi<JobInfo[]>(`/integrations/queues/dead-letter/my-jobs${query ? `?${query}` : ''}`, { token });
  },

  reprocessDeadLetterJob: (token: string, jobId: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/queues/dead-letter/jobs/${jobId}/reprocess`, {
      method: 'POST',
      token,
    }),
};

// Manual Sync API
export interface ManualSyncResponse {
  success: boolean;
  message: string;
}

export interface BulkSyncResponse {
  success: boolean;
  message: string;
  count: number;
}

export const manualSyncApi = {
  // Sync a single entity
  syncEntity: (token: string, entityId: string) =>
    fetchApi<ManualSyncResponse>(`/integrations/manual-sync/entity/${entityId}`, {
      method: 'POST',
      token,
    }),

  // Sync a single node
  syncNode: (token: string, nodeId: string) =>
    fetchApi<ManualSyncResponse>(`/integrations/manual-sync/node/${nodeId}`, {
      method: 'POST',
      token,
    }),

  // Sync a single service
  syncService: (token: string, serviceId: string) =>
    fetchApi<ManualSyncResponse>(`/integrations/manual-sync/service/${serviceId}`, {
      method: 'POST',
      token,
    }),

  // Sync all entities (optionally filtered by entityTypeKey)
  syncAllEntities: (token: string, entityTypeKey?: string) =>
    fetchApi<BulkSyncResponse>('/integrations/manual-sync/entities', {
      method: 'POST',
      token,
      body: JSON.stringify({ entityTypeKey }),
    }),

  // Sync all nodes (optionally filtered by nodeTypeKey)
  syncAllNodes: (token: string, nodeTypeKey?: string) =>
    fetchApi<BulkSyncResponse>('/integrations/manual-sync/nodes', {
      method: 'POST',
      token,
      body: JSON.stringify({ nodeTypeKey }),
    }),

  // Sync all services (optionally filtered by serviceTemplateKey)
  syncAllServices: (token: string, serviceTemplateKey?: string) =>
    fetchApi<BulkSyncResponse>('/integrations/manual-sync/services', {
      method: 'POST',
      token,
      body: JSON.stringify({ serviceTemplateKey }),
    }),

  // Sync all resources of a specific type
  syncBulk: (token: string, resourceType: 'entity' | 'node' | 'service', options?: {
    entityTypeKey?: string;
    nodeTypeKey?: string;
    serviceTemplateKey?: string;
  }) =>
    fetchApi<BulkSyncResponse>(`/integrations/manual-sync/bulk/${resourceType}`, {
      method: 'POST',
      token,
      body: JSON.stringify(options || {}),
    }),

  // Retry building relationships for all resources with pending relationships
  retryRelationships: (token: string, provider: string = 'shopify') =>
    fetchApi<{
      success: boolean;
      message: string;
      total: number;
      succeeded: number;
      stillPending: number;
      failed: number;
    }>(`/integrations/manual-sync/retry-relationships`, {
      method: 'POST',
      token,
      body: JSON.stringify({ provider }),
    }),

  // Force rebuild relationships for ALL synced resources (regardless of syncStage)
  // Use when relationships are missing but resources show as 'complete'
  forceRebuildRelationships: (token: string, provider: string = 'shopify', resourceType?: string) =>
    fetchApi<{
      success: boolean;
      message: string;
      total: number;
      succeeded: number;
      stillPending: number;
      failed: number;
      skipped: number;
    }>(`/integrations/manual-sync/force-rebuild-relationships`, {
      method: 'POST',
      token,
      body: JSON.stringify({ provider, resourceType }),
    }),
};

// Manual Unsync API - Remove resources from external systems
export interface UnsyncResponse {
  success: boolean;
  message: string;
  syncResourceId?: string;
  externalId?: string;
  deletedFromProvider?: boolean;
}

export interface BulkUnsyncResponse {
  success: boolean;
  message: string;
  total: number;
  succeeded: number;
  failed: number;
  results: Array<{
    resourceId: string;
    success: boolean;
    error?: string;
  }>;
}

export const manualUnsyncApi = {
  // Unsync a single entity from external systems
  unsyncEntity: (token: string, entityId: string, options?: {
    deleteFromProvider?: boolean;
    connectionId?: string;
  }) => {
    const params = new URLSearchParams();
    if (options?.deleteFromProvider !== undefined) {
      params.set('deleteFromProvider', String(options.deleteFromProvider));
    }
    if (options?.connectionId) {
      params.set('connectionId', options.connectionId);
    }
    const queryString = params.toString();
    return fetchApi<UnsyncResponse>(
      `/integrations/manual-unsync/entity/${entityId}${queryString ? `?${queryString}` : ''}`,
      { method: 'POST', token }
    );
  },

  // Unsync a single node from external systems
  unsyncNode: (token: string, nodeId: string, options?: {
    deleteFromProvider?: boolean;
    connectionId?: string;
  }) => {
    const params = new URLSearchParams();
    if (options?.deleteFromProvider !== undefined) {
      params.set('deleteFromProvider', String(options.deleteFromProvider));
    }
    if (options?.connectionId) {
      params.set('connectionId', options.connectionId);
    }
    const queryString = params.toString();
    return fetchApi<UnsyncResponse>(
      `/integrations/manual-unsync/node/${nodeId}${queryString ? `?${queryString}` : ''}`,
      { method: 'POST', token }
    );
  },

  // Unsync a single service from external systems
  unsyncService: (token: string, serviceId: string, options?: {
    deleteFromProvider?: boolean;
    connectionId?: string;
  }) => {
    const params = new URLSearchParams();
    if (options?.deleteFromProvider !== undefined) {
      params.set('deleteFromProvider', String(options.deleteFromProvider));
    }
    if (options?.connectionId) {
      params.set('connectionId', options.connectionId);
    }
    const queryString = params.toString();
    return fetchApi<UnsyncResponse>(
      `/integrations/manual-unsync/service/${serviceId}${queryString ? `?${queryString}` : ''}`,
      { method: 'POST', token }
    );
  },

  // Bulk unsync multiple resources
  unsyncBulk: (token: string, data: {
    resourceType: 'entity' | 'node' | 'service';
    resourceIds: string[];
    deleteFromProvider?: boolean;
    connectionId?: string;
  }) =>
    fetchApi<BulkUnsyncResponse>('/integrations/manual-unsync/bulk', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  // Clear all sync records for a resource type WITHOUT deleting from external systems
  // Use this when you want to reset sync state while keeping data in Shopify
  clearSyncRecordsByType: (token: string, data: {
    resourceType: 'entity' | 'node' | 'service';
    provider?: string;
  }) =>
    fetchApi<{
      success: boolean;
      message: string;
      cleared: number;
      resourceType: string;
      provider?: string;
    }>('/integrations/manual-unsync/clear-by-type', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),
};
