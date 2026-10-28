const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const TOKEN_KEY = 'auth_tokens';
const TENANT_KEY = 'tenant_id';

interface FetchOptions extends RequestInit {
  token?: string;
  skipAuthRefresh?: boolean;
}

function getStoredTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TENANT_KEY);
}

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

// Token refresh state management
let isRefreshing = false;
let refreshPromise: Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> | null = null;

function getStoredTokens(): { accessToken: string; refreshToken: string; expiresIn: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(TOKEN_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

function storeTokens(tokens: { accessToken: string; refreshToken: string; expiresIn: number }) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
}

function clearStoredTokens() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
}

async function refreshTokens(): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
  const tokens = getStoredTokens();
  if (!tokens?.refreshToken) {
    throw new ApiError(401, 'No refresh token available');
  }

  const response = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: tokens.refreshToken }),
  });

  if (!response.ok) {
    clearStoredTokens();
    throw new ApiError(401, 'Session expired. Please log in again.');
  }

  const newTokens = await response.json();
  storeTokens(newTokens);
  return newTokens;
}

async function fetchApi<T>(endpoint: string, options: FetchOptions = {}): Promise<T> {
  const { token, skipAuthRefresh, ...fetchOptions } = options;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const authToken = token || getStoredTokens()?.accessToken;
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  // Add tenant ID header for multi-tenant isolation
  const tenantId = getStoredTenantId();
  if (tenantId) {
    headers['x-tenant-id'] = tenantId;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...fetchOptions,
    headers,
  });

  // Handle 401 with automatic token refresh
  if (response.status === 401 && !skipAuthRefresh && authToken) {
    // Prevent multiple simultaneous refresh attempts
    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = refreshTokens();
    }

    try {
      const newTokens = await refreshPromise!;
      isRefreshing = false;
      refreshPromise = null;

      // Retry the original request with new token
      headers['Authorization'] = `Bearer ${newTokens.accessToken}`;
      const retryResponse = await fetch(`${API_URL}${endpoint}`, {
        ...fetchOptions,
        headers,
      });

      if (!retryResponse.ok) {
        const error = await retryResponse.json().catch(() => ({ message: 'An error occurred' }));
        throw new ApiError(retryResponse.status, error.message || 'An error occurred');
      }

      const text = await retryResponse.text();
      return text ? JSON.parse(text) : (null as T);
    } catch (refreshError) {
      isRefreshing = false;
      refreshPromise = null;

      // Redirect to login on refresh failure
      if (typeof window !== 'undefined') {
        clearStoredTokens();
        window.location.href = '/login';
      }
      throw refreshError;
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'An error occurred' }));
    throw new ApiError(response.status, error.message || 'An error occurred');
  }

  // Handle empty responses
  const text = await response.text();
  return text ? JSON.parse(text) : (null as T);
}

// Auth API
export const authApi = {
  signup: (data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    companyName: string;
    companySlug: string;
  }) => fetchApi<{ accessToken: string; refreshToken: string; expiresIn: number }>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  login: (data: { email: string; password: string }) =>
    fetchApi<{ accessToken: string; refreshToken: string; expiresIn: number }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  me: (token: string) =>
    fetchApi<{
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      role: string;
      tenantId: string;
    }>('/auth/me', { token }),

  refresh: (refreshToken: string) =>
    fetchApi<{ accessToken: string; refreshToken: string; expiresIn: number }>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),

  forgotPassword: (email: string) =>
    fetchApi<{ message: string; resetToken?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token: string, newPassword: string) =>
    fetchApi<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),

  updateProfile: (token: string, data: { firstName?: string; lastName?: string; email?: string }) =>
    fetchApi('/auth/profile', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    fetchApi<{ message: string }>('/auth/password', {
      method: 'PUT',
      token,
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};

// Entity API
export const entityApi = {
  getAll: (token: string) =>
    fetchApi<Array<{
      id: string;
      name: string;
      slug: string;
      image: string | null;
      parentId: string | null;
      metadata: Record<string, any> | null;
      position: number;
      variants?: Array<{
        id: string;
        name: string;
        slug: string;
        position: number;
      }>;
    }>>('/entities', { token }),

  getTree: (token: string, rootId?: string) =>
    fetchApi<Array<any>>(`/entities/tree${rootId ? `?rootId=${rootId}` : ''}`, { token }),

  getChildren: (token: string, parentId?: string) =>
    fetchApi<Array<any>>(parentId ? `/entities/children/${parentId}` : '/entities/children', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<any>(`/entities/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchApi<any>(`/entities/slug/${slug}`, { token }),

  create: (token: string, data: {
    name: string;
    slug?: string;
    image?: string;
    parentId?: string;
    entityTypeId?: string;
    metadata?: Record<string, any>;
  }) =>
    fetchApi<any>('/entities', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: {
    name?: string;
    slug?: string;
    image?: string;
    parentId?: string | null;
    entityTypeId?: string | null;
    metadata?: Record<string, any>;
  }) =>
    fetchApi<any>(`/entities/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, entityIds: string[], parentId?: string) =>
    fetchApi<any>(parentId ? `/entities/reorder/${parentId}` : '/entities/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ entityIds }),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/entities/${id}`, {
      method: 'DELETE',
      token,
    }),

  bulkImport: (token: string, entities: Array<{
    name: string;
    slug?: string;
    image?: string;
    parentName?: string;
    entityType?: string;
    metadata?: Record<string, any>;
    attributes?: Record<string, string>;
    variants?: string;
  }>) =>
    fetchApi<{ created: number; updated: number; errors: Array<{ row: number; error: string }> }>('/entities/import', {
      method: 'POST',
      token,
      body: JSON.stringify({ entities }),
    }),

  setVariants: (token: string, entityId: string, variantIds: string[]) =>
    fetchApi<any>(`/entities/${entityId}/variants`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ variantIds }),
    }),
};

// EntityType API
export const entityTypeApi = {
  getAll: (token: string) =>
    fetchApi<Array<{
      id: string;
      key: string;
      label: string;
      description: string | null;
      position: number;
    }>>('/entity-types', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<{
      id: string;
      key: string;
      label: string;
      description: string | null;
      position: number;
    }>(`/entity-types/${id}`, { token }),

  create: (token: string, data: {
    key: string;
    label: string;
    description?: string;
  }) =>
    fetchApi<any>('/entity-types', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: {
    key?: string;
    label?: string;
    description?: string;
  }) =>
    fetchApi<any>(`/entity-types/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, typeIds: string[]) =>
    fetchApi<any>('/entity-types/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ typeIds }),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/entity-types/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// NodeType API
export const nodeTypeApi = {
  getAll: (token: string) =>
    fetchApi<Array<{
      id: string;
      key: string;
      label: string;
      description: string | null;
      position: number;
    }>>('/node-types', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<{
      id: string;
      key: string;
      label: string;
      description: string | null;
      position: number;
    }>(`/node-types/${id}`, { token }),

  create: (token: string, data: {
    key: string;
    label: string;
    description?: string;
  }) =>
    fetchApi<any>('/node-types', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: {
    key?: string;
    label?: string;
    description?: string;
  }) =>
    fetchApi<any>(`/node-types/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, typeIds: string[]) =>
    fetchApi<any>('/node-types/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ typeIds }),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/node-types/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// EntityVariant API
export const entityVariantApi = {
  getAll: (token: string) =>
    fetchApi<Array<{
      id: string;
      name: string;
      slug: string;
      position: number;
    }>>('/entity-variants', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<{
      id: string;
      name: string;
      slug: string;
      position: number;
    }>(`/entity-variants/${id}`, { token }),

  create: (token: string, data: {
    name: string;
    slug?: string;
  }) =>
    fetchApi<any>('/entity-variants', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: {
    name?: string;
    slug?: string;
  }) =>
    fetchApi<any>(`/entity-variants/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, variantIds: string[]) =>
    fetchApi<any>('/entity-variants/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ variantIds }),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/entity-variants/${id}`, {
      method: 'DELETE',
      token,
    }),

  linkEntity: (token: string, variantId: string, entityId: string) =>
    fetchApi<any>(`/entity-variants/${variantId}/entities/${entityId}`, {
      method: 'POST',
      token,
    }),

  unlinkEntity: (token: string, variantId: string, entityId: string) =>
    fetchApi<{ success: boolean }>(`/entity-variants/${variantId}/entities/${entityId}`, {
      method: 'DELETE',
      token,
    }),

  getEntitiesForVariant: (token: string, variantId: string) =>
    fetchApi<any[]>(`/entity-variants/${variantId}/entities`, { token }),
};

// NodeGroup API
export const nodeGroupApi = {
  getAll: (token: string) =>
    fetchApi<Array<{
      id: string;
      name: string;
      iconUrl: string | null;
      position: number;
    }>>('/node-groups', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<any>(`/node-groups/${id}`, { token }),

  create: (token: string, data: {
    name: string;
    iconUrl?: string;
    position?: number;
  }) =>
    fetchApi<any>('/node-groups', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: {
    name?: string;
    iconUrl?: string;
    position?: number;
  }) =>
    fetchApi<any>(`/node-groups/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, nodeGroupIds: string[]) =>
    fetchApi<any>('/node-groups/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ nodeGroupIds }),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/node-groups/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// Node API
export const nodeApi = {
  getAll: (token: string) =>
    fetchApi<Array<any>>('/nodes', { token }),

  getTree: (token: string, rootId?: string) =>
    fetchApi<Array<any>>(`/nodes/tree${rootId ? `?rootId=${rootId}` : ''}`, { token }),

  getChildren: (token: string, parentId?: string) =>
    fetchApi<Array<any>>(parentId ? `/nodes/children/${parentId}` : '/nodes/children', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<any>(`/nodes/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchApi<any>(`/nodes/slug/${slug}`, { token }),

  getByEntity: (token: string, entityId: string) =>
    fetchApi<Array<any>>(`/nodes/by-entity/${entityId}`, { token }),

  getByNodeGroup: (token: string, nodeGroupId: string) =>
    fetchApi<Array<any>>(`/nodes/by-node-group/${nodeGroupId}`, { token }),

  getRelated: (token: string, nodeId: string) =>
    fetchApi<Array<any>>(`/nodes/related/${nodeId}`, { token }),

  create: (token: string, data: {
    name: string;
    slug?: string;
    parentId?: string;
    usageType?: string;
    isActive?: boolean;
    isMenuItem?: boolean;
    isPrimary?: boolean;
    entityId?: string;
    nodeGroupId?: string;
    title?: string;
    shortDescription?: string;
    descriptionHtml?: string;
    seoTitle?: string;
    seoDescription?: string;
    imageAltText?: string;
    image?: string;
    position?: number;
  }) =>
    fetchApi<any>('/nodes', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: {
    name?: string;
    slug?: string;
    parentId?: string | null;
    usageType?: string;
    isActive?: boolean;
    isMenuItem?: boolean;
    isPrimary?: boolean;
    entityId?: string | null;
    nodeGroupId?: string | null;
    title?: string;
    shortDescription?: string;
    descriptionHtml?: string;
    seoTitle?: string;
    seoDescription?: string;
    imageAltText?: string;
    image?: string;
    position?: number;
  }) =>
    fetchApi<any>(`/nodes/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, nodeIds: string[], parentId?: string) =>
    fetchApi<any>(parentId ? `/nodes/reorder/${parentId}` : '/nodes/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ nodeIds }),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/nodes/${id}`, {
      method: 'DELETE',
      token,
    }),

  bulkImport: (token: string, nodes: Array<{
    name: string;
    slug?: string;
    parentSlug?: string;
    entitySlug?: string;
    nodeGroupName?: string;
    usageType?: string;
    isActive?: boolean;
    isMenuItem?: boolean;
    isPrimary?: boolean;
    title?: string;
    shortDescription?: string;
    descriptionHtml?: string;
    seoTitle?: string;
    seoDescription?: string;
    imageAltText?: string;
    image?: string;
  }>) =>
    fetchApi<{ created: number; updated: number; errors: Array<{ row: number; error: string }> }>('/nodes/import', {
      method: 'POST',
      token,
      body: JSON.stringify({ nodes }),
    }),
};

// ==================== ServiceTemplate API ====================

import type {
  ServiceTemplate,
  CreateServiceTemplateData,
  UpdateServiceTemplateData,
} from '@/types';

export const serviceTemplateApi = {
  getAll: (token: string) =>
    fetchApi<ServiceTemplate[]>('/service-templates', { token }),

  getById: (token: string, id: string) =>
    fetchApi<ServiceTemplate>(`/service-templates/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchApi<ServiceTemplate>(`/service-templates/slug/${slug}`, { token }),

  create: (token: string, data: CreateServiceTemplateData) =>
    fetchApi<ServiceTemplate>('/service-templates', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateServiceTemplateData) =>
    fetchApi<ServiceTemplate>(`/service-templates/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/service-templates/${id}`, {
      method: 'DELETE',
      token,
    }),

  reorder: (token: string, templateIds: string[]) =>
    fetchApi<{ success: boolean }>('/service-templates/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ templateIds }),
    }),

  bulkImport: (token: string, templates: Array<{
    key: string;
    slug?: string;
    name: string;
    isActive?: boolean;
    isPrimary?: boolean;
    description?: string;
    variantSchema?: string;
    ui?: string;
    metadata?: string;
  }>) =>
    fetchApi<{ created: number; updated: number; errors: string[] }>(
      '/service-templates/bulk-import',
      {
        method: 'POST',
        token,
        body: JSON.stringify({ templates }),
      }
    ),
};

// ==================== Service API ====================

import type {
  Service,
  CreateServiceData,
  UpdateServiceData,
} from '@/types';

export const serviceApi = {
  getAll: (token: string) =>
    fetchApi<Service[]>('/services', { token }),

  getById: (token: string, id: string) =>
    fetchApi<Service>(`/services/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchApi<Service>(`/services/slug/${slug}`, { token }),

  getByEntity: (token: string, entityId: string) =>
    fetchApi<Service[]>(`/services/by-entity/${entityId}`, { token }),

  getByTemplate: (token: string, serviceTemplateId: string) =>
    fetchApi<Service[]>(`/services/by-template/${serviceTemplateId}`, { token }),

  create: (token: string, data: CreateServiceData) =>
    fetchApi<Service>('/services', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateServiceData) =>
    fetchApi<Service>(`/services/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/services/${id}`, {
      method: 'DELETE',
      token,
    }),

  bulkImport: (token: string, services: Array<{
    name: string;
    slug?: string;
    sku?: string;
    serviceVariant?: string; // Template variant option label (e.g., "Original", "Premium")
    price?: number;
    currency?: string;
    seoTitle?: string;
    seoDescription?: string;
    image?: string;
    icon?: string;
    isActive?: boolean;
    serviceTemplate: string; // Template name (e.g., "Battery Replacement")
    entity: string; // Entity name
    entityVariant?: string; // Entity variant name (e.g., "Pro", "Max")
  }>) =>
    fetchApi<{ created: number; updated: number; errors: string[] }>(
      '/services/bulk-import',
      {
        method: 'POST',
        token,
        body: JSON.stringify({ services }),
      }
    ),

  generate: (token: string, data: {
    entityIds: string[];
    templateIds: string[];
    variantSelections?: Record<string, string[]>;
    entityVariantSelections?: Record<string, string[]>;
    price?: number;
    currency?: string;
  }) =>
    fetchApi<{ created: number; errors: string[] }>(
      '/services/generate',
      {
        method: 'POST',
        token,
        body: JSON.stringify(data),
      }
    ),
};

// ==================== Entity Attribute API ====================

import type {
  EntityAttribute,
  CreateEntityAttributeData,
  UpdateEntityAttributeData,
  AttributeValue,
  CreateAttributeValueData,
  UpdateAttributeValueData,
  EntityAttributeValue,
} from '@/types';

export const entityAttributeApi = {
  getAll: (token: string) =>
    fetchApi<EntityAttribute[]>('/entity-attributes', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<EntityAttribute>(`/entity-attributes/${id}`, { token }),

  create: (token: string, data: CreateEntityAttributeData) =>
    fetchApi<EntityAttribute>('/entity-attributes', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateEntityAttributeData) =>
    fetchApi<EntityAttribute>(`/entity-attributes/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/entity-attributes/${id}`, {
      method: 'DELETE',
      token,
    }),

  reorder: (token: string, attributeIds: string[]) =>
    fetchApi<EntityAttribute[]>('/entity-attributes/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ attributeIds }),
    }),

  // Attribute Values
  getValues: (token: string, attributeId: string) =>
    fetchApi<AttributeValue[]>(`/entity-attributes/${attributeId}/values`, { token }),

  createValue: (token: string, attributeId: string, data: CreateAttributeValueData) =>
    fetchApi<AttributeValue>(`/entity-attributes/${attributeId}/values`, {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  updateValue: (token: string, attributeId: string, id: string, data: UpdateAttributeValueData) =>
    fetchApi<AttributeValue>(`/entity-attributes/${attributeId}/values/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  deleteValue: (token: string, attributeId: string, id: string) =>
    fetchApi<{ success: boolean }>(`/entity-attributes/${attributeId}/values/${id}`, {
      method: 'DELETE',
      token,
    }),

  reorderValues: (token: string, attributeId: string, valueIds: string[]) =>
    fetchApi<AttributeValue[]>(`/entity-attributes/${attributeId}/values/reorder`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ valueIds }),
    }),
};

// ==================== Entity Attribute Value API ====================

export const entityAttributeValueApi = {
  getAll: (token: string, entityId: string) =>
    fetchApi<EntityAttributeValue[]>(`/entities/${entityId}/attributes`, { token }),

  set: (token: string, entityId: string, attributeValueIds: string[]) =>
    fetchApi<EntityAttributeValue[]>(`/entities/${entityId}/attributes`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ attributeValueIds }),
    }),

  add: (token: string, entityId: string, attributeValueId: string) =>
    fetchApi<EntityAttributeValue>(`/entities/${entityId}/attributes`, {
      method: 'POST',
      token,
      body: JSON.stringify({ attributeValueId }),
    }),

  remove: (token: string, entityId: string, attributeValueId: string) =>
    fetchApi<{ success: boolean }>(`/entities/${entityId}/attributes/${attributeValueId}`, {
      method: 'DELETE',
      token,
    }),
};

// ==================== Integration API ====================

import type {
  ExternalConnection,
  CreateExternalConnectionData,
  UpdateExternalConnectionData,
  SyncResource,
  CreateSyncResourceData,
  UpdateSyncResourceData,
  SyncJob,
  CreateSyncJobData,
  UpdateSyncJobData,
  MappingSet,
  CreateMappingSetData,
  UpdateMappingSetData,
  FieldMapping,
  CreateFieldMappingData,
  UpdateFieldMappingData,
  IntegrationLog,
  CreateIntegrationLogData,
  SyncTargetConfig,
  CreateSyncTargetConfigData,
  UpdateSyncTargetConfigData,
} from '@/types';

// External Connection API
export const externalConnectionApi = {
  getAll: (token: string) =>
    fetchApi<ExternalConnection[]>('/integrations/connections', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<ExternalConnection>(`/integrations/connections/${id}`, { token }),

  getByProvider: (token: string, provider: string) =>
    fetchApi<ExternalConnection>(`/integrations/connections/provider/${provider}`, { token }),

  create: (token: string, data: CreateExternalConnectionData) =>
    fetchApi<ExternalConnection>('/integrations/connections', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateExternalConnectionData) =>
    fetchApi<ExternalConnection>(`/integrations/connections/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/integrations/connections/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// Sync Resource API
export const syncResourceApi = {
  getAll: (token: string, filters?: { provider?: string; syncStatus?: string }) => {
    const params = new URLSearchParams();
    if (filters?.provider) params.append('provider', filters.provider);
    if (filters?.syncStatus) params.append('syncStatus', filters.syncStatus);
    const queryString = params.toString();
    return fetchApi<SyncResource[]>(`/integrations/sync-resources${queryString ? `?${queryString}` : ''}`, { token });
  },

  getOne: (token: string, id: string) =>
    fetchApi<SyncResource>(`/integrations/sync-resources/${id}`, { token }),

  getByResource: (token: string, provider: string, resourceType: string, resourceId: string, targetType: string) =>
    fetchApi<SyncResource>(`/integrations/sync-resources/by-resource/${provider}/${resourceType}/${resourceId}/${targetType}`, { token }),

  create: (token: string, data: CreateSyncResourceData) =>
    fetchApi<SyncResource>('/integrations/sync-resources', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateSyncResourceData) =>
    fetchApi<SyncResource>(`/integrations/sync-resources/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/integrations/sync-resources/${id}`, {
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
    return fetchApi<SyncJob[]>(`/integrations/sync-jobs${query ? `?${query}` : ''}`, { token });
  },

  getOne: (token: string, id: string) =>
    fetchApi<SyncJob>(`/integrations/sync-jobs/${id}`, { token }),

  getPending: (token: string, provider?: string) =>
    fetchApi<SyncJob[]>(`/integrations/sync-jobs/pending${provider ? `?provider=${provider}` : ''}`, { token }),

  create: (token: string, data: CreateSyncJobData) =>
    fetchApi<SyncJob>('/integrations/sync-jobs', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateSyncJobData) =>
    fetchApi<SyncJob>(`/integrations/sync-jobs/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchApi<{ success: boolean }>(`/integrations/sync-jobs/${id}`, {
      method: 'DELETE',
      token,
    }),
};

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

// Integration Log API
export const integrationLogApi = {
  getAll: (token: string, options?: { provider?: string; level?: string; limit?: number; offset?: number }) => {
    const params = new URLSearchParams();
    if (options?.provider) params.append('provider', options.provider);
    if (options?.level) params.append('level', options.level);
    if (options?.limit) params.append('limit', String(options.limit));
    if (options?.offset) params.append('offset', String(options.offset));
    const query = params.toString();
    return fetchApi<{ logs: IntegrationLog[]; total: number }>(`/integrations/logs${query ? `?${query}` : ''}`, { token });
  },

  getByResource: (token: string, resourceType: string, resourceId: string, limit?: number) =>
    fetchApi<IntegrationLog[]>(`/integrations/logs/by-resource/${resourceType}/${resourceId}${limit ? `?limit=${limit}` : ''}`, { token }),

  create: (token: string, data: CreateIntegrationLogData) =>
    fetchApi<IntegrationLog>('/integrations/logs', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  deleteOld: (token: string, olderThanDays: number) =>
    fetchApi<{ deleted: number }>(`/integrations/logs/cleanup?olderThanDays=${olderThanDays}`, {
      method: 'DELETE',
      token,
    }),
};

// Provider Metadata API
export interface ProviderMetadataResponse {
  key: string;
  name: string;
  description?: string;
  logo?: string;
  docsUrl?: string;
}

export interface TargetTypeResponse {
  key: string;
  label: string;
  description?: string;
  isDynamic?: boolean;
  subtypeLabel?: string;
  hasMetafields?: boolean;
}

export interface TargetSubtypeResponse {
  key: string;
  label: string;
  description?: string;
}

export interface FieldDefinitionResponse {
  key: string;
  label: string;
  type: string;
  group?: string;
  required?: boolean;
  description?: string;
}

export interface TransformerResponse {
  key: string;
  label: string;
  description?: string;
  configSchema?: Record<string, unknown>;
}

export interface ResourceTypeResponse {
  key: string;
  label: string;
  description?: string;
}

export interface CredentialFieldResponse {
  key: string;
  label: string;
  type: 'string' | 'password' | 'url';
  required: boolean;
  placeholder?: string;
  description?: string;
}

export interface CredentialSchemaResponse {
  fields: CredentialFieldResponse[];
}

export const providerMetadataApi = {
  getAllProviders: (token: string) =>
    fetchApi<ProviderMetadataResponse[]>('/integrations/providers', { token }),

  getTargetTypes: (token: string, provider: string) =>
    fetchApi<TargetTypeResponse[]>(`/integrations/providers/${provider}/target-types`, { token }),

  getTargetFields: (token: string, provider: string, targetType: string) =>
    fetchApi<FieldDefinitionResponse[]>(`/integrations/providers/${provider}/target-types/${targetType}/fields`, { token }),

  getTransformers: (token: string, provider: string) =>
    fetchApi<TransformerResponse[]>(`/integrations/providers/${provider}/transformers`, { token }),

  getCredentialSchema: (token: string, provider: string) =>
    fetchApi<CredentialSchemaResponse>(`/integrations/providers/${provider}/credential-schema`, { token }),

  /**
   * Get dynamic subtypes for a target type (e.g., metaobject types from Shopify)
   * Requires a connectionId to use the connection's credentials for API calls
   */
  getTargetSubtypes: (token: string, connectionId: string, targetType: string) =>
    fetchApi<TargetSubtypeResponse[]>(
      `/integrations/providers/connections/${connectionId}/target-types/${targetType}/subtypes`,
      { token },
    ),

  /**
   * Get fields for a dynamic subtype (e.g., fields for a specific metaobject type)
   * Requires a connectionId to use the connection's credentials for API calls
   */
  getTargetSubtypeFields: (token: string, connectionId: string, targetType: string, subtype: string) =>
    fetchApi<FieldDefinitionResponse[]>(
      `/integrations/providers/connections/${connectionId}/target-types/${targetType}/subtypes/${subtype}/fields`,
      { token },
    ),
};

export interface ResourceTypeKeyResponse {
  key: string;
  label: string;
}

export const resourceTypeApi = {
  getAll: (token: string) =>
    fetchApi<ResourceTypeResponse[]>('/integrations/resource-types', { token }),

  getFields: (token: string, resourceType: string) =>
    fetchApi<FieldDefinitionResponse[]>(`/integrations/resource-types/${resourceType}/fields`, { token }),

  getKeys: (token: string, resourceType: string) =>
    fetchApi<ResourceTypeKeyResponse[]>(`/integrations/resource-types/${resourceType}/keys`, { token }),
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
    fetchApi<{ success: boolean }>(`/integrations/queues/${queueName}/jobs/${jobId}/retry`, {
      method: 'POST',
      token,
    }),

  retryAllFailed: (token: string, queueName: string) =>
    fetchApi<{ retriedCount: number }>(`/integrations/queues/${queueName}/retry-all`, {
      method: 'POST',
      token,
    }),

  removeJob: (token: string, queueName: string, jobId: string) =>
    fetchApi<{ success: boolean }>(`/integrations/queues/${queueName}/jobs/${jobId}`, {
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
    fetchApi<{ success: boolean }>(`/integrations/queues/${queueName}/pause`, {
      method: 'POST',
      token,
    }),

  resumeQueue: (token: string, queueName: string) =>
    fetchApi<{ success: boolean }>(`/integrations/queues/${queueName}/resume`, {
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
    fetchApi<{ success: boolean }>(`/integrations/queues/dead-letter/jobs/${jobId}/reprocess`, {
      method: 'POST',
      token,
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

// ==================== Shopify-Specific API ====================

import type {
  ShopifySalesChannel,
  ShopifyConfig,
  ShopifyConfigUpdate,
  ShopifyPublishResult,
  ShopifyBulkPublishResult,
  ShopifyCollectionPublicationStatus,
  ShopifySyncedCollection,
  ShopifyMenu,
} from '@/types';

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

export { ApiError };

