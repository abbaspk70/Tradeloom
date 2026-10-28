import { IsString, IsNotEmpty, IsOptional, IsBoolean, IsObject, IsUUID, IsIn, IsNumber, IsArray } from 'class-validator';

// ============================================================================
// ExternalConnection DTOs
// ============================================================================

export class CreateExternalConnectionDto {
  @IsString()
  @IsNotEmpty()
  provider: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsObject()
  @IsNotEmpty()
  credentials: Record<string, unknown>;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpdateExternalConnectionDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsObject()
  @IsOptional()
  credentials?: Record<string, unknown>;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

// ============================================================================
// SyncResource DTOs
// ============================================================================

export class CreateSyncResourceDto {
  @IsString()
  @IsNotEmpty()
  provider: string;

  @IsString()
  @IsNotEmpty()
  resourceType: string;

  @IsUUID()
  @IsNotEmpty()
  resourceId: string;

  @IsString()
  @IsNotEmpty()
  targetType: string;

  @IsString()
  @IsOptional()
  externalId?: string;

  @IsString()
  @IsOptional()
  externalHandle?: string;

  @IsString()
  @IsIn(['pending', 'syncing', 'synced', 'failed', 'unsyncing', 'deleted'])
  syncStatus: string;

  @IsString()
  @IsOptional()
  syncHash?: string;

  @IsString()
  @IsOptional()
  errorMessage?: string;
}

export class UpdateSyncResourceDto {
  @IsString()
  @IsOptional()
  externalId?: string;

  @IsString()
  @IsOptional()
  externalHandle?: string;

  @IsString()
  @IsIn(['pending', 'syncing', 'synced', 'failed', 'unsyncing', 'deleted'])
  @IsOptional()
  syncStatus?: string;

  @IsString()
  @IsOptional()
  syncHash?: string;

  @IsString()
  @IsOptional()
  errorMessage?: string;
}

export class UnsyncResourceDto {
  @IsBoolean()
  @IsOptional()
  deleteFromProvider?: boolean; // Default true - also delete from external system

  @IsUUID()
  @IsOptional()
  connectionId?: string; // Which connection to unsync from (optional if only one)
}

export class BulkUnsyncDto {
  @IsString()
  @IsNotEmpty()
  resourceType: string; // 'entity', 'node', or 'service'

  @IsArray()
  @IsUUID('all', { each: true })
  resourceIds: string[];

  @IsBoolean()
  @IsOptional()
  deleteFromProvider?: boolean; // Default true

  @IsUUID()
  @IsOptional()
  connectionId?: string;
}

// ============================================================================
// SyncJob DTOs
// ============================================================================

export class CreateSyncJobDto {
  @IsString()
  @IsNotEmpty()
  provider: string;

  @IsString()
  @IsNotEmpty()
  resourceType: string;

  @IsUUID()
  @IsNotEmpty()
  resourceId: string;

  @IsString()
  @IsNotEmpty()
  targetType: string;

  @IsString()
  @IsIn(['create', 'update', 'delete'])
  action: string;

  @IsString()
  @IsIn(['pending', 'processing', 'completed', 'failed'])
  @IsOptional()
  status?: string;
}

export class UpdateSyncJobDto {
  @IsString()
  @IsIn(['pending', 'processing', 'completed', 'failed'])
  @IsOptional()
  status?: string;
}

// ============================================================================
// MappingSet DTOs
// ============================================================================

export class CreateMappingSetDto {
  @IsString()
  @IsNotEmpty()
  provider: string;

  @IsString()
  @IsNotEmpty()
  resourceType: string;

  @IsString()
  @IsNotEmpty()
  targetType: string;

  @IsString()
  @IsOptional()
  targetSubtype?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  nodeTypeFilter?: string[];

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpdateMappingSetDto {
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  nodeTypeFilter?: string[];

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

// ============================================================================
// FieldMapping DTOs
// ============================================================================

export class CreateFieldMappingDto {
  @IsUUID()
  @IsNotEmpty()
  mappingSetId: string;

  @IsString()
  @IsNotEmpty()
  internalField: string;

  @IsString()
  @IsNotEmpty()
  externalField: string;

  @IsString()
  @IsNotEmpty()
  transformer: string;

  @IsObject()
  @IsOptional()
  config?: Record<string, unknown>;

  @IsNumber()
  @IsOptional()
  position?: number;

  @IsBoolean()
  @IsOptional()
  enabled?: boolean;
}

export class UpdateFieldMappingDto {
  @IsString()
  @IsOptional()
  internalField?: string;

  @IsString()
  @IsOptional()
  externalField?: string;

  @IsString()
  @IsOptional()
  transformer?: string;

  @IsObject()
  @IsOptional()
  config?: Record<string, unknown>;

  @IsNumber()
  @IsOptional()
  position?: number;

  @IsBoolean()
  @IsOptional()
  enabled?: boolean;
}

export class ReorderFieldMappingsDto {
  @IsArray()
  @IsUUID('all', { each: true })
  fieldMappingIds: string[];
}

// ============================================================================
// IntegrationLog DTOs
// ============================================================================

export class CreateIntegrationLogDto {
  @IsString()
  @IsOptional()
  provider?: string;

  @IsString()
  @IsOptional()
  resourceType?: string;

  @IsUUID()
  @IsOptional()
  resourceId?: string;

  @IsString()
  @IsIn(['info', 'warning', 'error'])
  level: string;

  @IsString()
  @IsNotEmpty()
  message: string;

  @IsObject()
  @IsOptional()
  payload?: Record<string, unknown>;
}

