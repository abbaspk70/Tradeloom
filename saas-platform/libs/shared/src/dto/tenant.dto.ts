import { IsString, IsNotEmpty, IsOptional, IsBoolean, IsObject, Matches } from 'class-validator';
import type { TenantSettings } from '../interfaces/tenant.interface';

export class CreateTenantDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Slug must contain only lowercase letters, numbers, and hyphens',
  })
  slug: string;

  @IsString()
  @IsOptional()
  domain?: string;

  @IsObject()
  @IsOptional()
  settings?: TenantSettings;
}

export class UpdateTenantDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  domain?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsObject()
  @IsOptional()
  settings?: TenantSettings;
}

export class TenantResponseDto {
  id: string;
  name: string;
  slug: string;
  domain?: string;
  isActive: boolean;
  settings?: TenantSettings;
  createdAt: Date;
  updatedAt: Date;
}

