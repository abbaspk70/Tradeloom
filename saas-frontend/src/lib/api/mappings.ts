import { fetchApi } from './client';
import type {
  MappingSet,
  CreateMappingSetData,
  UpdateMappingSetData,
  FieldMapping,
  CreateFieldMappingData,
  UpdateFieldMappingData,
  SyncTargetConfig,
  CreateSyncTargetConfigData,
  UpdateSyncTargetConfigData,
} from '@/types';

// Mapping Config API
// Mapping Set API
export const mappingSetApi = {
  getAll: (token: string, provider?: string) =>
    fetchApi<MappingSet[]>(`/integrations/mapping-sets${provider ? `?provider=${provider}` : ''}`, { token }),

  getOne: (token: string, id: string) =>
    fetchApi<MappingSet>(`/integrations/mapping-sets/${id}`, { token }),

  getByProvider: (token: string, provider: string, resourceType: string, targetType: string) => {
    const params = new URLSearchParams();
    params.append('resourceType', resourceType);
    params.append('targetType', targetType);
    return fetchApi<MappingSet>(`/integrations/mapping-sets/by-provider/${provider}?${params.toString()}`, { token });
  },

  create: (token: string, data: CreateMappingSetData) =>
    fetchApi<MappingSet>('/integrations/mapping-sets', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateMappingSetData) =>
    fetchApi<MappingSet>(`/integrations/mapping-sets/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchApi<boolean>(`/integrations/mapping-sets/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// Field Mapping API
export const fieldMappingApi = {
  getAll: (token: string, mappingSetId: string) =>
    fetchApi<FieldMapping[]>(`/integrations/mapping-sets/${mappingSetId}/field-mappings`, { token }),

  getOne: (token: string, mappingSetId: string, id: string) =>
    fetchApi<FieldMapping>(`/integrations/mapping-sets/${mappingSetId}/field-mappings/${id}`, { token }),

  create: (token: string, mappingSetId: string, data: Omit<CreateFieldMappingData, 'mappingSetId'>) =>
    fetchApi<FieldMapping>(`/integrations/mapping-sets/${mappingSetId}/field-mappings`, {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, mappingSetId: string, id: string, data: UpdateFieldMappingData) =>
    fetchApi<FieldMapping>(`/integrations/mapping-sets/${mappingSetId}/field-mappings/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, mappingSetId: string, id: string) =>
    fetchApi<boolean>(`/integrations/mapping-sets/${mappingSetId}/field-mappings/${id}`, {
      method: 'DELETE',
      token,
    }),

  reorder: (token: string, mappingSetId: string, fieldMappingIds: string[]) =>
    fetchApi<FieldMapping[]>(`/integrations/mapping-sets/${mappingSetId}/field-mappings/reorder`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ fieldMappingIds }),
    }),
};

// Sync Target Config API
export const syncTargetConfigApi = {
  getAll: (token: string, provider?: string, resourceType?: string) => {
    const params = new URLSearchParams();
    if (provider) params.append('provider', provider);
    if (resourceType) params.append('resourceType', resourceType);
    const query = params.toString();
    return fetchApi<SyncTargetConfig[]>(`/integrations/sync-target-configs${query ? `?${query}` : ''}`, { token });
  },

  getOne: (token: string, id: string) =>
    fetchApi<SyncTargetConfig>(`/integrations/sync-target-configs/${id}`, { token }),

  getByResourceTypeKey: (token: string, provider: string, resourceType: string, resourceTypeKey: string) =>
    fetchApi<SyncTargetConfig | null>(
      `/integrations/sync-target-configs/by-key/${provider}/${resourceType}/${resourceTypeKey}`,
      { token }
    ),

  create: (token: string, data: CreateSyncTargetConfigData) =>
    fetchApi<SyncTargetConfig>('/integrations/sync-target-configs', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateSyncTargetConfigData) =>
    fetchApi<SyncTargetConfig>(`/integrations/sync-target-configs/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/integrations/sync-target-configs/${id}`, {
      method: 'DELETE',
      token,
    }),

  upsert: (token: string, data: CreateSyncTargetConfigData) =>
    fetchApi<SyncTargetConfig>('/integrations/sync-target-configs/upsert', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),
};
