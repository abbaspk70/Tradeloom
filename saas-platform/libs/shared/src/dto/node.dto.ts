import { IsString, IsNotEmpty, IsOptional, IsBoolean, IsUUID, IsInt, Min, IsArray } from 'class-validator';

// NodeGroup DTOs
export class CreateNodeGroupDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  iconUrl?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class UpdateNodeGroupDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  iconUrl?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class ReorderNodeGroupsDto {
  @IsArray()
  @IsUUID('4', { each: true })
  nodeGroupIds: string[];
}

// NodeType DTOs
export class CreateNodeTypeDto {
  @IsString()
  @IsNotEmpty()
  key: string;

  @IsString()
  @IsNotEmpty()
  label: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class UpdateNodeTypeDto {
  @IsString()
  @IsOptional()
  key?: string;

  @IsString()
  @IsOptional()
  label?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class ReorderNodeTypesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  typeIds: string[];
}

// Node DTOs
export class CreateNodeDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsUUID()
  @IsOptional()
  parentId?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsBoolean()
  @IsOptional()
  isMenuItem?: boolean;

  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @IsUUID()
  @IsOptional()
  entityId?: string;

  @IsUUID()
  @IsOptional()
  nodeGroupId?: string;

  @IsUUID()
  @IsOptional()
  nodeTypeId?: string;

  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  shortDescription?: string;

  @IsString()
  @IsOptional()
  descriptionHtml?: string;

  @IsString()
  @IsOptional()
  seoTitle?: string;

  @IsString()
  @IsOptional()
  seoDescription?: string;

  @IsString()
  @IsOptional()
  imageAltText?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class UpdateNodeDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsUUID()
  @IsOptional()
  parentId?: string | null;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsBoolean()
  @IsOptional()
  isMenuItem?: boolean;

  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @IsUUID()
  @IsOptional()
  entityId?: string | null;

  @IsUUID()
  @IsOptional()
  nodeGroupId?: string | null;

  @IsUUID()
  @IsOptional()
  nodeTypeId?: string | null;

  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  shortDescription?: string;

  @IsString()
  @IsOptional()
  descriptionHtml?: string;

  @IsString()
  @IsOptional()
  seoTitle?: string;

  @IsString()
  @IsOptional()
  seoDescription?: string;

  @IsString()
  @IsOptional()
  imageAltText?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class ReorderNodesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  nodeIds: string[];
}

// Bulk Import DTOs
export class BulkCreateNodeDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  parentName?: string; // Reference parent node by name for CSV imports

  @IsString()
  @IsOptional()
  entityName?: string; // Reference entity by name for CSV imports

  @IsString()
  @IsOptional()
  nodeGroupName?: string;

  @IsString()
  @IsOptional()
  nodeTypeName?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsBoolean()
  @IsOptional()
  isMenuItem?: boolean;

  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  shortDescription?: string;

  @IsString()
  @IsOptional()
  descriptionHtml?: string;

  @IsString()
  @IsOptional()
  seoTitle?: string;

  @IsString()
  @IsOptional()
  seoDescription?: string;

  @IsString()
  @IsOptional()
  imageAltText?: string;

  @IsString()
  @IsOptional()
  image?: string;
}

export class BulkImportNodesDto {
  @IsArray()
  nodes: BulkCreateNodeDto[];
}

// Response DTOs
export class NodeGroupResponseDto {
  id: string;
  name: string;
  iconUrl: string | null;
  position: number;
  tenantId: string;
  createdAt: Date;
  updatedAt: Date;
}

export class NodeResponseDto {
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

export class NodeTreeNodeDto extends NodeResponseDto {
  children: NodeTreeNodeDto[];
  relatedNodes?: NodeResponseDto[];
}

