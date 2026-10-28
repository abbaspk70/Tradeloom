import { fetchApi } from './client';
import type {
  ServiceTemplate,
  CreateServiceTemplateData,
  UpdateServiceTemplateData,
  Service,
  CreateServiceData,
  UpdateServiceData,
} from '@/types';

// ==================== ServiceTemplate API ====================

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
