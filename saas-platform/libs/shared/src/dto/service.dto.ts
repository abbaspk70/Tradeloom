import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

// ==================== ServiceTemplate DTOs ====================

// Variant Schema Option DTO
export class VariantSchemaOptionDto {
  @IsString()
  key: string;

  @IsString()
  label: string;

  @IsString()
  @IsOptional()
  warranty?: string;

  @IsNumber()
  @IsOptional()
  position?: number;

  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

// Variant Schema DTO
export class VariantSchemaDto {
  @IsString()
  @IsOptional()
  type?: string; // 'enum', 'boolean', 'string'

  @IsString()
  @IsOptional()
  key?: string;

  @IsString()
  @IsOptional()
  label?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantSchemaOptionDto)
  @IsOptional()
  options?: VariantSchemaOptionDto[];
}

// Description Schema DTO
export class DescriptionSchemaDto {
  @IsString()
  @IsOptional()
  html_template?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  placeholders?: string[];
}

// UI Schema DTO
export class UiSchemaDto {
  @IsString()
  @IsOptional()
  icon?: string;

  @IsString()
  @IsOptional()
  badge?: string;

  @IsString()
  @IsOptional()
  color?: string;
}

export class CreateServiceTemplateDto {
  @IsString()
  key: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  name: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @IsBoolean()
  @IsOptional()
  hasVariants?: boolean;

  @ValidateNested()
  @Type(() => DescriptionSchemaDto)
  @IsOptional()
  description?: DescriptionSchemaDto;

  @ValidateNested()
  @Type(() => VariantSchemaDto)
  @IsOptional()
  variantSchema?: VariantSchemaDto | null;

  @ValidateNested()
  @Type(() => UiSchemaDto)
  @IsOptional()
  ui?: UiSchemaDto;

  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class UpdateServiceTemplateDto {
  @IsString()
  @IsOptional()
  key?: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @IsBoolean()
  @IsOptional()
  hasVariants?: boolean;

  @ValidateNested()
  @Type(() => DescriptionSchemaDto)
  @IsOptional()
  description?: DescriptionSchemaDto;

  @ValidateNested()
  @Type(() => VariantSchemaDto)
  @IsOptional()
  variantSchema?: VariantSchemaDto | null;

  @ValidateNested()
  @Type(() => UiSchemaDto)
  @IsOptional()
  ui?: UiSchemaDto;

  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class ReorderServiceTemplatesDto {
  @IsArray()
  @IsString({ each: true })
  templateIds: string[];
}

export class BulkCreateServiceTemplateDto {
  @IsString()
  key: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  name: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @IsBoolean()
  @IsOptional()
  hasVariants?: boolean;

  @IsOptional()
  description?: string; // JSON string for CSV import

  @IsOptional()
  variantSchema?: string; // JSON string for CSV import, null if hasVariants is false

  @IsOptional()
  ui?: string; // JSON string for CSV import

  @IsOptional()
  metadata?: string; // JSON string for CSV import
}

export class BulkImportServiceTemplatesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkCreateServiceTemplateDto)
  templates: BulkCreateServiceTemplateDto[];
}

// ==================== Service DTOs ====================

export class CreateServiceDto {
  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  sku?: string;

  @IsString()
  @IsOptional()
  variantKey?: string;

  @IsNumber()
  @IsOptional()
  price?: number;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsString()
  @IsOptional()
  seoTitle?: string;

  @IsString()
  @IsOptional()
  seoDescription?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsString()
  @IsOptional()
  icon?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsString()
  serviceTemplateId: string;

  @IsString()
  entityId: string;

  @IsString()
  @IsOptional()
  entityVariantId?: string;
}

export class UpdateServiceDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  sku?: string;

  @IsString()
  @IsOptional()
  variantKey?: string;

  @IsNumber()
  @IsOptional()
  price?: number;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsString()
  @IsOptional()
  seoTitle?: string;

  @IsString()
  @IsOptional()
  seoDescription?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsString()
  @IsOptional()
  icon?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsString()
  @IsOptional()
  serviceTemplateId?: string;

  @IsString()
  @IsOptional()
  entityId?: string;

  @IsString()
  @IsOptional()
  entityVariantId?: string | null;
}

export class ReorderServicesDto {
  @IsArray()
  @IsString({ each: true })
  serviceIds: string[];
}

export class BulkCreateServiceDto {
  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  sku?: string;

  // Template variant option label (e.g., "Original", "Premium")
  @IsString()
  @IsOptional()
  serviceVariant?: string;

  @IsNumber()
  @IsOptional()
  price?: number;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsString()
  @IsOptional()
  seoTitle?: string;

  @IsString()
  @IsOptional()
  seoDescription?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsString()
  @IsOptional()
  icon?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  // For CSV import - use template name instead of key/ID
  @IsString()
  serviceTemplate: string;

  // For CSV import - use entity name instead of ID
  @IsString()
  entity: string;

  // For CSV import - use entity variant name instead of ID (optional)
  @IsString()
  @IsOptional()
  entityVariant?: string;
}

export class BulkImportServicesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkCreateServiceDto)
  services: BulkCreateServiceDto[];
}

// ==================== Service Generation DTOs ====================

export class GenerateServiceVariantOptionDto {
  @IsString()
  key: string;

  @IsString()
  label: string;
}

export class GenerateServiceRequestDto {
  @IsArray()
  @IsString({ each: true })
  entityIds: string[];

  @IsArray()
  @IsString({ each: true })
  templateIds: string[];

  // For templates with variants: map of templateId -> array of selected variant option keys
  @IsOptional()
  variantSelections?: Record<string, string[]>;

  // For entities with variants: map of entityId -> array of selected entity variant IDs
  @IsOptional()
  entityVariantSelections?: Record<string, string[]>;

  @IsNumber()
  @IsOptional()
  price?: number;

  @IsString()
  @IsOptional()
  currency?: string;
}
