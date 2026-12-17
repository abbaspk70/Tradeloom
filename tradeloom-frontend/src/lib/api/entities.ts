import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchAllPages, fetchParsed, toQueryString } from './client';
import type {
  EntityPageQuery,
  BulkImportEntityRow,
  CreateAttributeValueData,
  AttributeImportRow,
  CreateEntityAttributeData,
  CreateEntityData,
  CreateEntityTypeData,
  CreateEntityVariantData,
  UpdateAttributeValueData,
  UpdateEntityAttributeData,
  UpdateEntityData,
  UpdateEntityTypeData,
  UpdateEntityVariantData,
} from '@/types';

// Entity API
export const entityApi = {
  // One page (with variants) for pickers, lookups and counts; the tree has getTree
  getPage: (token: string, query: EntityPageQuery = {}) =>
    fetchParsed(Contracts.EntityPageResponseSchema, `/entities${toQueryString({ ...query, ids: query.ids?.join(',') })}`, { token }),

  // Every matching entity, for CSV export
  getAllPages: (token: string, query: Omit<EntityPageQuery, 'page' | 'limit'> = {}) =>
    fetchAllPages((page, limit) => entityApi.getPage(token, { ...query, page, limit })),

  getTree: (token: string, rootId?: string) =>
    fetchParsed(z.array(Contracts.EntityTreeNodeResponseSchema), `/entities/tree${rootId ? `?rootId=${rootId}` : ''}`, { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.EntityResponseSchema, `/entities/${id}`, { token }),

  create: (token: string, data: CreateEntityData) =>
    fetchParsed(Contracts.EntityResponseSchema, '/entities', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateEntityData) =>
    fetchParsed(Contracts.EntityResponseSchema, `/entities/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, entityIds: string[], parentId?: string) =>
    fetchParsed(z.array(Contracts.EntityResponseSchema), parentId ? `/entities/reorder/${parentId}` : '/entities/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ entityIds }),
    }),

  // What deleting it would also remove or unlink, for the confirm dialog
  deleteImpact: (token: string, id: string) =>
    fetchParsed(Contracts.DeleteImpactSchema, `/entities/${id}/delete-impact`, { token }),

  // cascade confirms a delete that removes or unlinks other records (409 otherwise)
  delete: (token: string, id: string, options: { cascade?: boolean } = {}) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/entities/${id}${options.cascade ? '?cascade=true' : ''}`, {
      method: 'DELETE',
      token,
    }),

  bulkImport: (token: string, entities: BulkImportEntityRow[]) =>
    fetchParsed(Contracts.BulkImportEntitiesResultSchema, '/entities/import', {
      method: 'POST',
      token,
      body: JSON.stringify({ entities }),
    }),

  setVariants: (token: string, entityId: string, variantIds: string[]) =>
    fetchParsed(Contracts.EntityResponseSchema, `/entities/${entityId}/variants`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ variantIds }),
    }),
};

// EntityType API
export const entityTypeApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.EntityTypeResponseSchema), '/entity-types', { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.EntityTypeResponseSchema, `/entity-types/${id}`, { token }),

  create: (token: string, data: CreateEntityTypeData) =>
    fetchParsed(Contracts.EntityTypeResponseSchema, '/entity-types', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateEntityTypeData) =>
    fetchParsed(Contracts.EntityTypeResponseSchema, `/entity-types/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, typeIds: string[]) =>
    fetchParsed(z.array(Contracts.EntityTypeResponseSchema), '/entity-types/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ typeIds }),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/entity-types/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// EntityVariant API
export const entityVariantApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.EntityVariantResponseSchema), '/entity-variants', { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.EntityVariantResponseSchema, `/entity-variants/${id}`, { token }),

  create: (token: string, data: CreateEntityVariantData) =>
    fetchParsed(Contracts.EntityVariantResponseSchema, '/entity-variants', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateEntityVariantData) =>
    fetchParsed(Contracts.EntityVariantResponseSchema, `/entity-variants/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, variantIds: string[]) =>
    fetchParsed(z.array(Contracts.EntityVariantResponseSchema), '/entity-variants/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ variantIds }),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/entity-variants/${id}`, {
      method: 'DELETE',
      token,
    }),

  linkEntity: (token: string, variantId: string, entityId: string) =>
    fetchParsed(Contracts.EntityEntityVariantRecordSchema, `/entity-variants/${variantId}/entities/${entityId}`, {
      method: 'POST',
      token,
    }),

  unlinkEntity: (token: string, variantId: string, entityId: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/entity-variants/${variantId}/entities/${entityId}`, {
      method: 'DELETE',
      token,
    }),

  getEntitiesForVariant: (token: string, variantId: string) =>
    fetchParsed(z.array(Contracts.EntityResponseSchema), `/entity-variants/${variantId}/entities`, { token }),
};

// ==================== Entity Attribute API ====================

export const entityAttributeApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.EntityAttributeResponseSchema), '/entity-attributes', { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.EntityAttributeResponseSchema, `/entity-attributes/${id}`, { token }),

  create: (token: string, data: CreateEntityAttributeData) =>
    fetchParsed(Contracts.EntityAttributeResponseSchema, '/entity-attributes', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateEntityAttributeData) =>
    fetchParsed(Contracts.EntityAttributeResponseSchema, `/entity-attributes/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/entity-attributes/${id}`, {
      method: 'DELETE',
      token,
    }),

  // Adds the attributes and values the shop lacks, all or nothing; dryRun: the plan only
  import: (token: string, rows: AttributeImportRow[], dryRun: boolean) =>
    fetchParsed(Contracts.AttributeImportResultSchema, '/entity-attributes/import', {
      method: 'POST',
      token,
      body: JSON.stringify({ rows, dryRun }),
    }),

  reorder: (token: string, attributeIds: string[]) =>
    fetchParsed(z.array(Contracts.EntityAttributeResponseSchema), '/entity-attributes/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ attributeIds }),
    }),

  // Attribute Values
  getValues: (token: string, attributeId: string) =>
    fetchParsed(z.array(Contracts.AttributeValueResponseSchema), `/entity-attributes/${attributeId}/values`, { token }),

  createValue: (token: string, attributeId: string, data: CreateAttributeValueData) =>
    fetchParsed(Contracts.AttributeValueResponseSchema, `/entity-attributes/${attributeId}/values`, {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  updateValue: (token: string, attributeId: string, id: string, data: UpdateAttributeValueData) =>
    fetchParsed(Contracts.AttributeValueResponseSchema, `/entity-attributes/${attributeId}/values/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  deleteValue: (token: string, attributeId: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/entity-attributes/${attributeId}/values/${id}`, {
      method: 'DELETE',
      token,
    }),

  reorderValues: (token: string, attributeId: string, valueIds: string[]) =>
    fetchParsed(z.array(Contracts.AttributeValueResponseSchema), `/entity-attributes/${attributeId}/values/reorder`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ valueIds }),
    }),
};

// ==================== Entity Attribute Value API ====================

export const entityAttributeValueApi = {
  getAll: (token: string, entityId: string) =>
    fetchParsed(z.array(Contracts.EntityAttributeValueResponseSchema), `/entities/${entityId}/attributes`, { token }),

  /** The values of any number of entities, in requests of as many ids as the API accepts. */
  getForEntities: async (token: string, entityIds: string[]) => {
    const values: Contracts.EntityAttributeValueResponse[] = [];
    for (let start = 0; start < entityIds.length; start += Contracts.ENTITY_ATTRIBUTE_VALUES_MAX_IDS) {
      const ids = entityIds.slice(start, start + Contracts.ENTITY_ATTRIBUTE_VALUES_MAX_IDS);
      values.push(
        ...(await fetchParsed(
          z.array(Contracts.EntityAttributeValueResponseSchema),
          `/entity-attribute-values?entityIds=${ids.join(',')}`,
          { token },
        )),
      );
    }
    return values;
  },

  set: (token: string, entityId: string, attributeValueIds: string[]) =>
    fetchParsed(z.array(Contracts.EntityAttributeValueResponseSchema), `/entities/${entityId}/attributes`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ attributeValueIds }),
    }),

  add: (token: string, entityId: string, attributeValueId: string) =>
    fetchParsed(Contracts.EntityAttributeValueResponseSchema, `/entities/${entityId}/attributes`, {
      method: 'POST',
      token,
      body: JSON.stringify({ attributeValueId }),
    }),

  remove: (token: string, entityId: string, attributeValueId: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/entities/${entityId}/attributes/${attributeValueId}`, {
      method: 'DELETE',
      token,
    }),
};
