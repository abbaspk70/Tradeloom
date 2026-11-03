import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchAllPages, fetchParsed, toQueryString } from './client';
import type {
  ServicePageQuery,
  BulkImportServiceRow,
  BulkImportServiceTemplateRow,
  CreateServiceData,
  CreateServiceTemplateData,
  BulkUpdateServicesData,
  GenerateServicesData,
  RenameServicesData,
  UpdateServiceData,
  UpdateServiceTemplateData,
} from '@/types';

// ==================== ServiceTemplate API ====================

export const serviceTemplateApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.ServiceTemplateResponseSchema), '/service-templates', { token }),

  getById: (token: string, id: string) =>
    fetchParsed(Contracts.ServiceTemplateResponseSchema, `/service-templates/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchParsed(Contracts.ServiceTemplateResponseSchema, `/service-templates/slug/${slug}`, { token }),

  create: (token: string, data: CreateServiceTemplateData) =>
    fetchParsed(Contracts.ServiceTemplateResponseSchema, '/service-templates', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateServiceTemplateData) =>
    fetchParsed(Contracts.ServiceTemplateResponseSchema, `/service-templates/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  // What deleting it would also remove or unlink, for the confirm dialog
  deleteImpact: (token: string, id: string) =>
    fetchParsed(Contracts.DeleteImpactSchema, `/service-templates/${id}/delete-impact`, { token }),

  // cascade confirms a delete that removes or unlinks other records (409 otherwise)
  delete: (token: string, id: string, options: { cascade?: boolean } = {}) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/service-templates/${id}${options.cascade ? '?cascade=true' : ''}`, {
      method: 'DELETE',
      token,
    }),

  reorder: (token: string, templateIds: string[]) =>
    fetchParsed(Contracts.SuccessResponseSchema, '/service-templates/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ templateIds }),
    }),

  bulkImport: (token: string, templates: BulkImportServiceTemplateRow[]) =>
    fetchParsed(
      Contracts.BulkImportServicesResultSchema,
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
  // One page; search (name, slug, SKU) and filters run in the database
  getPage: (token: string, query: ServicePageQuery = {}) =>
    fetchParsed(Contracts.ServicePageResponseSchema, `/services${toQueryString(query)}`, { token }),

  // Every matching service, for CSV export
  getAllPages: (token: string, query: Omit<ServicePageQuery, 'page' | 'limit'> = {}) =>
    fetchAllPages((page, limit) => serviceApi.getPage(token, { ...query, page, limit })),

  getById: (token: string, id: string) =>
    fetchParsed(Contracts.ServiceResponseSchema, `/services/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchParsed(Contracts.ServiceResponseSchema, `/services/slug/${slug}`, { token }),

  getByEntity: (token: string, entityId: string) =>
    fetchParsed(z.array(Contracts.ServiceResponseSchema), `/services/by-entity/${entityId}`, { token }),

  getByTemplate: (token: string, serviceTemplateId: string) =>
    fetchParsed(z.array(Contracts.ServiceResponseSchema), `/services/by-template/${serviceTemplateId}`, { token }),

  create: (token: string, data: CreateServiceData) =>
    fetchParsed(Contracts.ServiceResponseSchema, '/services', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateServiceData) =>
    fetchParsed(Contracts.ServiceResponseSchema, `/services/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/services/${id}`, {
      method: 'DELETE',
      token,
    }),

  /** Any number of CSV rows, sent in chunks the API accepts (in file order). */
  bulkImport: async (token: string, services: BulkImportServiceRow[]) => {
    const total = { created: 0, updated: 0, errors: [] as string[] };
    for (let start = 0; start < services.length; start += Contracts.BULK_IMPORT_SERVICES_MAX) {
      const result = await fetchParsed(Contracts.BulkImportServicesResultSchema, '/services/bulk-import', {
        method: 'POST',
        token,
        body: JSON.stringify({ services: services.slice(start, start + Contracts.BULK_IMPORT_SERVICES_MAX) }),
      });
      total.created += result.created;
      total.updated += result.updated;
      total.errors.push(...result.errors);
    }
    return total;
  },

  /** The same change to any number of services, sent in chunks the API accepts. */
  bulkUpdate: async (token: string, ids: string[], data: BulkUpdateServicesData['data']) => {
    let updated = 0;
    for (let start = 0; start < ids.length; start += Contracts.BULK_UPDATE_SERVICES_MAX) {
      const result = await fetchParsed(Contracts.BulkUpdateServicesResultSchema, '/services/bulk-update', {
        method: 'POST',
        token,
        body: JSON.stringify({ ids: ids.slice(start, start + Contracts.BULK_UPDATE_SERVICES_MAX), data }),
      });
      updated += result.updated;
    }
    return { updated };
  },

  // Name the services of a type or a device from their type's pattern again
  renamePreview: (token: string, data: RenameServicesData) =>
    fetchParsed(Contracts.RenameServicesPreviewSchema, '/services/rename/preview', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  rename: (token: string, data: RenameServicesData) =>
    fetchParsed(Contracts.RenameServicesResultSchema, '/services/rename', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  generate: (token: string, data: GenerateServicesData) =>
    fetchParsed(
      Contracts.GenerateServicesResultSchema,
      '/services/generate',
      {
        method: 'POST',
        token,
        body: JSON.stringify(data),
      }
    ),
};
