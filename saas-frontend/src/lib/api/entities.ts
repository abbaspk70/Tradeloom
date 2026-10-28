import { fetchApi } from './client';
import type {
  AttributeValue,
  CreateAttributeValueData,
  CreateEntityAttributeData,
  CreateEntityData,
  CreateEntityTypeData,
  CreateEntityVariantData,
  Entity,
  EntityAttribute,
  EntityAttributeValue,
  EntityEntityVariant,
  EntityTreeNode,
  EntityType,
  EntityVariant,
  UpdateAttributeValueData,
  UpdateEntityAttributeData,
  UpdateEntityData,
  UpdateEntityTypeData,
  UpdateEntityVariantData,
} from '@/types';

// Entity API
export const entityApi = {
  getAll: (token: string) =>
    fetchApi<Entity[]>('/entities', { token }),

  getTree: (token: string, rootId?: string) =>
    fetchApi<EntityTreeNode[]>(`/entities/tree${rootId ? `?rootId=${rootId}` : ''}`, { token }),

  getChildren: (token: string, parentId?: string) =>
    fetchApi<Entity[]>(parentId ? `/entities/children/${parentId}` : '/entities/children', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<Entity>(`/entities/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchApi<Entity>(`/entities/slug/${slug}`, { token }),

  create: (token: string, data: CreateEntityData) =>
    fetchApi<Entity>('/entities', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateEntityData) =>
    fetchApi<Entity>(`/entities/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, entityIds: string[], parentId?: string) =>
    fetchApi<Entity[]>(parentId ? `/entities/reorder/${parentId}` : '/entities/reorder', {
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
    metadata?: Record<string, unknown>;
    attributes?: Record<string, string>;
    variants?: string;
  }>) =>
    fetchApi<{ created: number; updated: number; errors: Array<{ row: number; error: string }> }>('/entities/import', {
      method: 'POST',
      token,
      body: JSON.stringify({ entities }),
    }),

  setVariants: (token: string, entityId: string, variantIds: string[]) =>
    fetchApi<Entity>(`/entities/${entityId}/variants`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ variantIds }),
    }),
};

// EntityType API
export const entityTypeApi = {
  getAll: (token: string) =>
    fetchApi<EntityType[]>('/entity-types', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<EntityType>(`/entity-types/${id}`, { token }),

  create: (token: string, data: CreateEntityTypeData) =>
    fetchApi<EntityType>('/entity-types', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateEntityTypeData) =>
    fetchApi<EntityType>(`/entity-types/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, typeIds: string[]) =>
    fetchApi<EntityType[]>('/entity-types/reorder', {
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

// EntityVariant API
export const entityVariantApi = {
  getAll: (token: string) =>
    fetchApi<EntityVariant[]>('/entity-variants', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<EntityVariant>(`/entity-variants/${id}`, { token }),

  create: (token: string, data: CreateEntityVariantData) =>
    fetchApi<EntityVariant>('/entity-variants', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateEntityVariantData) =>
    fetchApi<EntityVariant>(`/entity-variants/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, variantIds: string[]) =>
    fetchApi<EntityVariant[]>('/entity-variants/reorder', {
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
    fetchApi<EntityEntityVariant>(`/entity-variants/${variantId}/entities/${entityId}`, {
      method: 'POST',
      token,
    }),

  unlinkEntity: (token: string, variantId: string, entityId: string) =>
    fetchApi<{ success: boolean }>(`/entity-variants/${variantId}/entities/${entityId}`, {
      method: 'DELETE',
      token,
    }),

  getEntitiesForVariant: (token: string, variantId: string) =>
    fetchApi<Entity[]>(`/entity-variants/${variantId}/entities`, { token }),
};

// ==================== Entity Attribute API ====================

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
