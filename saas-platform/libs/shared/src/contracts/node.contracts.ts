import { z } from 'zod';
import { jsonObject, optionalNotNull } from './common.contracts';

// Conventions: see auth.contracts.ts.

const PositionSchema = z.number().int().min(0);
const UuidV4ListSchema = z.array(z.uuidv4());

// ==================== NodeGroup ====================

export const CreateNodeGroupSchema = z.strictObject({
  name: z.string().min(1),
  iconUrl: z.string().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type CreateNodeGroupDto = z.infer<typeof CreateNodeGroupSchema>;

export const UpdateNodeGroupSchema = z.strictObject({
  name: optionalNotNull(z.string()),
  iconUrl: z.string().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type UpdateNodeGroupDto = z.infer<typeof UpdateNodeGroupSchema>;

export const ReorderNodeGroupsSchema = z.strictObject({
  nodeGroupIds: UuidV4ListSchema,
});
export type ReorderNodeGroupsDto = z.infer<typeof ReorderNodeGroupsSchema>;

// ==================== NodeType ====================

export const CreateNodeTypeSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  description: z.string().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type CreateNodeTypeDto = z.infer<typeof CreateNodeTypeSchema>;

export const UpdateNodeTypeSchema = z.strictObject({
  key: optionalNotNull(z.string()),
  label: optionalNotNull(z.string()),
  description: z.string().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type UpdateNodeTypeDto = z.infer<typeof UpdateNodeTypeSchema>;

export const ReorderNodeTypesSchema = z.strictObject({
  typeIds: UuidV4ListSchema,
});
export type ReorderNodeTypesDto = z.infer<typeof ReorderNodeTypesSchema>;

// ==================== Node ====================

const NodeContentShape = {
  isActive: optionalNotNull(z.boolean()),
  isMenuItem: optionalNotNull(z.boolean()),
  isPrimary: optionalNotNull(z.boolean()),
  title: z.string().nullish(),
  shortDescription: z.string().nullish(),
  descriptionHtml: z.string().nullish(),
  seoTitle: z.string().nullish(),
  seoDescription: z.string().nullish(),
  imageAltText: z.string().nullish(),
  image: z.string().nullish(),
  position: optionalNotNull(PositionSchema),
};

export const CreateNodeSchema = z.strictObject({
  name: z.string().min(1),
  slug: optionalNotNull(z.string()),
  parentId: z.guid().nullish(),
  entityId: z.guid().nullish(),
  nodeGroupId: z.guid().nullish(),
  nodeTypeId: z.guid().nullish(),
  ...NodeContentShape,
});
export type CreateNodeDto = z.infer<typeof CreateNodeSchema>;

export const UpdateNodeSchema = z.strictObject({
  name: optionalNotNull(z.string()),
  slug: optionalNotNull(z.string()),
  parentId: z.guid().nullish(),
  entityId: z.guid().nullish(),
  nodeGroupId: z.guid().nullish(),
  nodeTypeId: z.guid().nullish(),
  ...NodeContentShape,
});
export type UpdateNodeDto = z.infer<typeof UpdateNodeSchema>;

export const ReorderNodesSchema = z.strictObject({
  nodeIds: UuidV4ListSchema,
});
export type ReorderNodesDto = z.infer<typeof ReorderNodesSchema>;

// CSV import row. Rows are not validated at the gateway: the service reports
// problems per row instead of rejecting the whole import.
export interface BulkCreateNodeDto {
  name: string;
  slug?: string;
  parentName?: string; // Reference parent node by name
  entityName?: string; // Reference entity by name
  nodeGroupName?: string;
  nodeTypeName?: string;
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
}

export const BulkImportNodesSchema = z.strictObject({
  nodes: z.array(jsonObject<BulkCreateNodeDto>()),
});
export type BulkImportNodesDto = z.infer<typeof BulkImportNodesSchema>;

// ==================== Responses ====================

export interface NodeGroupResponseDto {
  id: string;
  name: string;
  iconUrl: string | null;
  position: number;
  tenantId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NodeResponseDto {
  id: string;
  name: string;
  slug: string;
  position: number;
  isActive: boolean;
  isMenuItem: boolean;
  isPrimary: boolean;
  entityId: string | null;
  nodeGroupId: string | null;
  nodeTypeId: string | null;
  parentId: string | null;
  title: string | null;
  shortDescription: string | null;
  descriptionHtml: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  imageAltText: string | null;
  image: string | null;
  tenantId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NodeTreeNodeDto extends NodeResponseDto {
  children: NodeTreeNodeDto[];
  relatedNodes?: NodeResponseDto[];
}
