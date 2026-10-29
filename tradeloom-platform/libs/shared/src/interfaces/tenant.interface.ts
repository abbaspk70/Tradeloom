import type { TenantSettings } from '@tradeloom/contracts';

export interface ITenant {
  id: string;
  name: string;
  slug: string;
  domain?: string;
  isActive: boolean;
  settings?: TenantSettings;
  createdAt: Date;
  updatedAt: Date;
}

export type { TenantSettings };

export interface TenantContext {
  tenantId: string;
  tenant?: ITenant;
}
