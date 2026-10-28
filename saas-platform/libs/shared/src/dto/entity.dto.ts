import { IsString, IsNotEmpty, IsOptional, IsObject, IsUUID, IsInt, Min, IsArray, IsBoolean, IsEnum, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateEntityDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  slug?: string; // Auto-generated if not provided

  @IsString()
  @IsOptional()
  image?: string;

  @IsUUID()
  @IsOptional()
  parentId?: string;

  @IsUUID()
  @IsOptional()
  entityTypeId?: string;

  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class UpdateEntityDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsUUID()
  @IsOptional()
  parentId?: string | null; // null to move to root

  @IsUUID()
  @IsOptional()
  entityTypeId?: string | null; // null to remove type

  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class ReorderEntitiesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  entityIds: string[]; // Ordered list of entity IDs
}

export class BulkCreateEntityDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsString()
  @IsOptional()
  parentName?: string; // Reference parent by name for CSV imports

  @IsString()
  @IsOptional()
  entityType?: string; // Entity type key for CSV imports

  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;

  @IsObject()
  @IsOptional()
  attributes?: Record<string, string>; // { attributeKey: valueLabel } for CSV imports

  @IsString()
  @IsOptional()
  variants?: string; // Comma-separated variant names for CSV imports
}

export class BulkImportEntitiesDto {
  @IsArray()
  entities: BulkCreateEntityDto[];
}

export class EntityResponseDto {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  parentId: string | null;
  metadata: Record<string, unknown> | null;
  position: number;
  tenantId: string;
  createdAt: Date;
  updatedAt: Date;
}

export class EntityTreeNodeDto extends EntityResponseDto {
  children: EntityTreeNodeDto[];
}

// ==================== EntityAttribute DTOs ====================

export enum AttributeDataType {
  STRING = 'STRING',
  NUMBER = 'NUMBER',
  BOOLEAN = 'BOOLEAN',
  ENUM = 'ENUM',
}

export class CreateEntityAttributeDto {
  @IsString()
  @IsNotEmpty()
  key: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEnum(AttributeDataType)
  @IsOptional()
  dataType?: AttributeDataType;

  @IsString()
  @IsOptional()
  unit?: string;

  @IsBoolean()
  @IsOptional()
  isFilterable?: boolean;

  @IsBoolean()
  @IsOptional()
  isTradeinKey?: boolean;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class UpdateEntityAttributeDto {
  @IsString()
  @IsOptional()
  key?: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsEnum(AttributeDataType)
  @IsOptional()
  dataType?: AttributeDataType;

  @IsString()
  @IsOptional()
  unit?: string;

  @IsBoolean()
  @IsOptional()
  isFilterable?: boolean;

  @IsBoolean()
  @IsOptional()
  isTradeinKey?: boolean;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class ReorderEntityAttributesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  attributeIds: string[];
}

// ==================== AttributeValue DTOs ====================

export class CreateAttributeValueDto {
  @IsString()
  @IsNotEmpty()
  value: string;

  @IsString()
  @IsNotEmpty()
  label: string;

  @IsObject()
  @IsOptional()
  meta?: Record<string, unknown>;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class UpdateAttributeValueDto {
  @IsString()
  @IsOptional()
  value?: string;

  @IsString()
  @IsOptional()
  label?: string;

  @IsObject()
  @IsOptional()
  meta?: Record<string, unknown>;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class ReorderAttributeValuesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  valueIds: string[];
}

// ==================== EntityAttributeValue DTOs ====================

export class SetEntityAttributeValueDto {
  @IsUUID()
  attributeValueId: string;
}

export class SetEntityAttributeValuesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  attributeValueIds: string[];
}

// ==================== EntityType DTOs ====================

export class CreateEntityTypeDto {
  @IsString()
  @IsNotEmpty()
  key: string; // "device", "brand", "series", etc.

  @IsString()
  @IsNotEmpty()
  label: string; // Human-readable label

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class UpdateEntityTypeDto {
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

export class ReorderEntityTypesDto {
  @IsArray()
  @IsUUID('4', { each: true })
  typeIds: string[]; // Ordered list of entity type IDs
}

// EntityVariant DTOs
export class CreateEntityVariantDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  slug?: string; // Auto-generated if not provided

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class UpdateEntityVariantDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  position?: number;
}

export class ReorderEntityVariantsDto {
  @IsArray()
  @IsUUID('4', { each: true })
  variantIds: string[]; // Ordered list of entity variant IDs
}

export class LinkEntityToVariantDto {
  @IsUUID()
  @IsNotEmpty()
  entityId: string;

  @IsUUID()
  @IsNotEmpty()
  entityVariantId: string;
}

export class SetEntityVariantsDto {
  @IsArray()
  @IsUUID('4', { each: true })
  variantIds: string[];
}
