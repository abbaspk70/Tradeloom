import { fetchApi } from './client';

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
