import { fetchApi } from './client';
import type {
  SyncResource,
} from '@/types';

// Collection Rule Set Template types and API
export interface CollectionRuleSetTemplateRule {
  column: string;
  relation: string;
  value: {
    source: string;
    resource: string;
    field: string;
    template?: string;
  };
}

export interface CollectionRuleSetTemplateResponse {
  id: string;
  provider: string;
  resourceType: string;
  resourceTypeKey: string;
  matchPolicy: string;
  rules: CollectionRuleSetTemplateRule[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCollectionRuleSetTemplateDto {
  provider: string;
  resourceType: string;
  resourceTypeKey: string;
  matchPolicy: string;
  rules: CollectionRuleSetTemplateRule[];
  isActive?: boolean;
}

export interface UpdateCollectionRuleSetTemplateDto {
  matchPolicy?: string;
  rules?: CollectionRuleSetTemplateRule[];
  isActive?: boolean;
}

export const collectionRuleSetTemplateApi = {
  getAll: (token: string, provider?: string, resourceType?: string) => {
    const params = new URLSearchParams();
    if (provider) params.append('provider', provider);
    if (resourceType) params.append('resourceType', resourceType);
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<CollectionRuleSetTemplateResponse[]>(
      `/integrations/collection-rule-set-templates${query}`,
      { token }
    );
  },

  getOne: (token: string, id: string) =>
    fetchApi<CollectionRuleSetTemplateResponse>(
      `/integrations/collection-rule-set-templates/${id}`,
      { token }
    ),

  getByResourceTypeKey: (
    token: string,
    provider: string,
    resourceType: string,
    resourceTypeKey: string
  ) =>
    fetchApi<CollectionRuleSetTemplateResponse | null>(
      `/integrations/collection-rule-set-templates/by-key/${provider}/${resourceType}/${resourceTypeKey}`,
      { token }
    ),

  create: (token: string, dto: CreateCollectionRuleSetTemplateDto) =>
    fetchApi<CollectionRuleSetTemplateResponse>(
      '/integrations/collection-rule-set-templates',
      { method: 'POST', token, body: JSON.stringify(dto) }
    ),

  update: (token: string, id: string, dto: UpdateCollectionRuleSetTemplateDto) =>
    fetchApi<CollectionRuleSetTemplateResponse>(
      `/integrations/collection-rule-set-templates/${id}`,
      { method: 'PUT', token, body: JSON.stringify(dto) }
    ),

  delete: (token: string, id: string) =>
    fetchApi<void>(`/integrations/collection-rule-set-templates/${id}`, {
      method: 'DELETE',
      token,
    }),

  upsert: (token: string, dto: CreateCollectionRuleSetTemplateDto) =>
    fetchApi<CollectionRuleSetTemplateResponse>(
      '/integrations/collection-rule-set-templates/upsert',
      { method: 'POST', token, body: JSON.stringify(dto) }
    ),
};

// Collection Rule Override types and API
export interface CollectionRuleOverrideRule {
  column: string;
  relation: string;
  condition: string;
}

export interface CollectionRuleOverrideResponse {
  id: string;
  provider: string;
  syncResourceId: string;
  matchPolicy: string | null;
  rules: CollectionRuleOverrideRule[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  syncResource?: SyncResource;
}

export interface CreateCollectionRuleOverrideDto {
  provider: string;
  syncResourceId: string;
  matchPolicy?: string | null;
  rules: CollectionRuleOverrideRule[];
  isActive?: boolean;
}

export interface UpdateCollectionRuleOverrideDto {
  matchPolicy?: string | null;
  rules?: CollectionRuleOverrideRule[];
  isActive?: boolean;
}

export const collectionRuleOverrideApi = {
  getAll: (token: string, provider?: string, syncResourceId?: string) => {
    const params = new URLSearchParams();
    if (provider) params.append('provider', provider);
    if (syncResourceId) params.append('syncResourceId', syncResourceId);
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<CollectionRuleOverrideResponse[]>(
      `/integrations/collection-rule-overrides${query}`,
      { token }
    );
  },

  getOne: (token: string, id: string) =>
    fetchApi<CollectionRuleOverrideResponse>(
      `/integrations/collection-rule-overrides/${id}`,
      { token }
    ),

  getBySyncResource: (token: string, provider: string, syncResourceId: string) =>
    fetchApi<CollectionRuleOverrideResponse | null>(
      `/integrations/collection-rule-overrides/by-sync-resource/${provider}/${syncResourceId}`,
      { token }
    ),

  create: (token: string, dto: CreateCollectionRuleOverrideDto) =>
    fetchApi<CollectionRuleOverrideResponse>(
      '/integrations/collection-rule-overrides',
      { method: 'POST', token, body: JSON.stringify(dto) }
    ),

  update: (token: string, id: string, dto: UpdateCollectionRuleOverrideDto) =>
    fetchApi<CollectionRuleOverrideResponse>(
      `/integrations/collection-rule-overrides/${id}`,
      { method: 'PUT', token, body: JSON.stringify(dto) }
    ),

  delete: (token: string, id: string) =>
    fetchApi<void>(`/integrations/collection-rule-overrides/${id}`, {
      method: 'DELETE',
      token,
    }),

  upsert: (token: string, dto: CreateCollectionRuleOverrideDto) =>
    fetchApi<CollectionRuleOverrideResponse>(
      '/integrations/collection-rule-overrides/upsert',
      { method: 'POST', token, body: JSON.stringify(dto) }
    ),
};
