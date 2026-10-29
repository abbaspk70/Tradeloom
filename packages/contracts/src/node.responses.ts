import { z } from 'zod';
import { EntityResponseSchema } from './entity.responses';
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

export const NodeResponseSchema = NodeRecordSchema.extend({
  // create/update include these for the sync event (entity also carries its
  // services, which the UI does not read from here)
  entity: EntityResponseSchema.nullish(),
  nodeGroup: NodeGroupRecordSchema.nullish(),
  parent: NodeRecordSchema.pick({ id: true, name: true, slug: true }).nullish(),
});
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
