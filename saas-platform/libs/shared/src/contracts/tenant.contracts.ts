import { z } from 'zod';
import type { TenantSettings } from '../interfaces/tenant.interface';
import { SlugSchema } from './auth.contracts';
import { jsonObject, optionalNotNull } from './common.contracts';

export const CreateTenantSchema = z.strictObject({
  name: z.string().min(1),
  slug: SlugSchema,
  domain: z.string().nullish(),
  settings: jsonObject<TenantSettings>().nullish(),
});
export type CreateTenantDto = z.infer<typeof CreateTenantSchema>;

export const UpdateTenantSchema = z.strictObject({
  name: optionalNotNull(z.string()),
  domain: z.string().nullish(),
  isActive: optionalNotNull(z.boolean()),
  settings: jsonObject<TenantSettings>().nullish(),
});
export type UpdateTenantDto = z.infer<typeof UpdateTenantSchema>;

export interface TenantResponseDto {
  id: string;
  name: string;
  slug: string;
  domain?: string;
  isActive: boolean;
  settings?: TenantSettings;
  createdAt: Date;
  updatedAt: Date;
}
