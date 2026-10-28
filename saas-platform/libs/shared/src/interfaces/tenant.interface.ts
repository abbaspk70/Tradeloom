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

export interface TenantSettings {
  maxUsers?: number;
  features?: string[];
  theme?: {
    primaryColor?: string;
    logo?: string;
  };
}

export interface TenantContext {
  tenantId: string;
  tenant?: ITenant;
}

