import { fetchApi } from './client';
import type {
  CreateNodeData,
  CreateNodeGroupData,
  CreateNodeTypeData,
  Node,
  NodeGroup,
  NodeTreeNode,
  NodeType,
  UpdateNodeData,
  UpdateNodeGroupData,
  UpdateNodeTypeData,
} from '@/types';

// NodeType API
export const nodeTypeApi = {
  getAll: (token: string) =>
    fetchApi<NodeType[]>('/node-types', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<NodeType>(`/node-types/${id}`, { token }),

  create: (token: string, data: CreateNodeTypeData) =>
    fetchApi<NodeType>('/node-types', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateNodeTypeData) =>
    fetchApi<NodeType>(`/node-types/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, typeIds: string[]) =>
    fetchApi<NodeType[]>('/node-types/reorder', {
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
    fetchApi<NodeGroup[]>('/node-groups', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<NodeGroup>(`/node-groups/${id}`, { token }),

  create: (token: string, data: CreateNodeGroupData) =>
    fetchApi<NodeGroup>('/node-groups', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateNodeGroupData) =>
    fetchApi<NodeGroup>(`/node-groups/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, nodeGroupIds: string[]) =>
    fetchApi<NodeGroup[]>('/node-groups/reorder', {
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
    fetchApi<Node[]>('/nodes', { token }),

  getTree: (token: string, rootId?: string) =>
    fetchApi<NodeTreeNode[]>(`/nodes/tree${rootId ? `?rootId=${rootId}` : ''}`, { token }),

  getChildren: (token: string, parentId?: string) =>
    fetchApi<Node[]>(parentId ? `/nodes/children/${parentId}` : '/nodes/children', { token }),

  getOne: (token: string, id: string) =>
    fetchApi<Node>(`/nodes/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchApi<Node>(`/nodes/slug/${slug}`, { token }),

  getByEntity: (token: string, entityId: string) =>
    fetchApi<Node[]>(`/nodes/by-entity/${entityId}`, { token }),

  getByNodeGroup: (token: string, nodeGroupId: string) =>
    fetchApi<Node[]>(`/nodes/by-node-group/${nodeGroupId}`, { token }),

  getRelated: (token: string, nodeId: string) =>
    fetchApi<Node[]>(`/nodes/related/${nodeId}`, { token }),

  create: (token: string, data: CreateNodeData) =>
    fetchApi<Node>('/nodes', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateNodeData) =>
    fetchApi<Node>(`/nodes/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, nodeIds: string[], parentId?: string) =>
    fetchApi<Node[]>(parentId ? `/nodes/reorder/${parentId}` : '/nodes/reorder', {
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
