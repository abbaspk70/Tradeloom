import { z } from 'zod';
import { paginatedResponse } from './common.contracts';
import {
  NodeGroupRecordSchema,
  NodeRecordSchema,
  NodeTypeRecordSchema,
} from './records.generated';

// Response shapes of the node-service endpoints. Conventions: see entity.responses.ts.

export const NodeTypeResponseSchema = NodeTypeRecordSchema;
export type NodeTypeResponse = z.infer<typeof NodeTypeResponseSchema>;

export const NodeGroupResponseSchema = NodeGroupRecordSchema;
export type NodeGroupResponse = z.infer<typeof NodeGroupResponseSchema>;

// Every node endpoint returns the node's own columns
export const NodeResponseSchema = NodeRecordSchema;
export type NodeResponse = z.infer<typeof NodeResponseSchema>;

export const NodePageResponseSchema = paginatedResponse(NodeResponseSchema);
export type NodePageResponse = z.infer<typeof NodePageResponseSchema>;

/**
 * The columns a node tree item carries: what the tree shows and how it is ordered and
 * nested, never the content (descriptions, SEO texts). The node-service selects exactly
 * these; a screen needing the whole node loads it by id.
 */
export const NODE_TREE_COLUMNS = {
  id: true,
  name: true,
  slug: true,
  parentId: true,
  position: true,
  isActive: true,
  isMenuItem: true,
  isPrimary: true,
  image: true,
  imageAltText: true,
  entityId: true,
  nodeGroupId: true,
  nodeTypeId: true,
} as const;

export type NodeTreeNodeResponse = Pick<
  NodeResponse,
  keyof typeof NODE_TREE_COLUMNS
> & {
  children: NodeTreeNodeResponse[];
};
export const NodeTreeNodeResponseSchema: z.ZodType<NodeTreeNodeResponse> =
  NodeResponseSchema.pick(NODE_TREE_COLUMNS).extend({
    get children() {
      return z.array(NodeTreeNodeResponseSchema);
    },
  });

export const BulkImportNodesResultSchema = z.object({
  created: z.number().int(),
  updated: z.number().int(),
  errors: z.array(z.object({ row: z.number().int(), error: z.string() })),
});
export type BulkImportNodesResult = z.infer<typeof BulkImportNodesResultSchema>;
