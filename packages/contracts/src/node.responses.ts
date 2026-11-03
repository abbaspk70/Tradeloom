import { z } from 'zod';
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

export type NodeTreeNodeResponse = NodeResponse & {
  children: NodeTreeNodeResponse[];
};
export const NodeTreeNodeResponseSchema: z.ZodType<NodeTreeNodeResponse> =
  NodeResponseSchema.extend({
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
