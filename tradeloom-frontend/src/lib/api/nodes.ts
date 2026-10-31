import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type {
  BulkImportNodeRow,
  CreateNodeData,
  CreateNodeGroupData,
  CreateNodeTypeData,
  UpdateNodeData,
  UpdateNodeGroupData,
  UpdateNodeTypeData,
} from '@/types';

// NodeType API
export const nodeTypeApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.NodeTypeResponseSchema), '/node-types', { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.NodeTypeResponseSchema, `/node-types/${id}`, { token }),

  create: (token: string, data: CreateNodeTypeData) =>
    fetchParsed(Contracts.NodeTypeResponseSchema, '/node-types', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateNodeTypeData) =>
    fetchParsed(Contracts.NodeTypeResponseSchema, `/node-types/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, typeIds: string[]) =>
    fetchParsed(z.array(Contracts.NodeTypeResponseSchema), '/node-types/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ typeIds }),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/node-types/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// NodeGroup API
export const nodeGroupApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.NodeGroupResponseSchema), '/node-groups', { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.NodeGroupResponseSchema, `/node-groups/${id}`, { token }),

  create: (token: string, data: CreateNodeGroupData) =>
    fetchParsed(Contracts.NodeGroupResponseSchema, '/node-groups', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateNodeGroupData) =>
    fetchParsed(Contracts.NodeGroupResponseSchema, `/node-groups/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, nodeGroupIds: string[]) =>
    fetchParsed(z.array(Contracts.NodeGroupResponseSchema), '/node-groups/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ nodeGroupIds }),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/node-groups/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// Node API
export const nodeApi = {
  getTree: (token: string, rootId?: string) =>
    fetchParsed(z.array(Contracts.NodeTreeNodeResponseSchema), `/nodes/tree${rootId ? `?rootId=${rootId}` : ''}`, { token }),

  getChildren: (token: string, parentId?: string) =>
    fetchParsed(z.array(Contracts.NodeResponseSchema), parentId ? `/nodes/children/${parentId}` : '/nodes/children', { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.NodeResponseSchema, `/nodes/${id}`, { token }),

  getBySlug: (token: string, slug: string) =>
    fetchParsed(Contracts.NodeResponseSchema, `/nodes/slug/${slug}`, { token }),

  getByEntity: (token: string, entityId: string) =>
    fetchParsed(z.array(Contracts.NodeResponseSchema), `/nodes/by-entity/${entityId}`, { token }),

  getByNodeGroup: (token: string, nodeGroupId: string) =>
    fetchParsed(z.array(Contracts.NodeResponseSchema), `/nodes/by-node-group/${nodeGroupId}`, { token }),

  getRelated: (token: string, nodeId: string) =>
    fetchParsed(z.array(Contracts.NodeResponseSchema), `/nodes/related/${nodeId}`, { token }),

  create: (token: string, data: CreateNodeData) =>
    fetchParsed(Contracts.NodeResponseSchema, '/nodes', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateNodeData) =>
    fetchParsed(Contracts.NodeResponseSchema, `/nodes/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, nodeIds: string[], parentId?: string) =>
    fetchParsed(z.array(Contracts.NodeResponseSchema), parentId ? `/nodes/reorder/${parentId}` : '/nodes/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ nodeIds }),
    }),

  // What deleting it would also remove or unlink, for the confirm dialog
  deleteImpact: (token: string, id: string) =>
    fetchParsed(Contracts.DeleteImpactSchema, `/nodes/${id}/delete-impact`, { token }),

  // cascade confirms a delete that removes or unlinks other records (409 otherwise)
  delete: (token: string, id: string, options: { cascade?: boolean } = {}) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/nodes/${id}${options.cascade ? '?cascade=true' : ''}`, {
      method: 'DELETE',
      token,
    }),

  bulkImport: (token: string, nodes: BulkImportNodeRow[]) =>
    fetchParsed(Contracts.BulkImportNodesResultSchema, '/nodes/import', {
      method: 'POST',
      token,
      body: JSON.stringify({ nodes }),
    }),
};
