import type { ApiTokenScope, TenantFeature } from '@tradeloom/contracts';

export interface IUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  tenantId: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export enum UserRole {
  SUPER_ADMIN = 'super_admin',
  TENANT_ADMIN = 'tenant_admin',
  USER = 'user',
}

export interface JwtPayload {
  sub: string;
  email: string;
  tenantId: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

/** AUTH_VALIDATE_TOKEN's answer: the token, checked against the user and shop as they are now */
export interface ValidatedToken extends JwtPayload {
  /** What the shop's plan gives (docs/design/chatbot.md § 1) */
  features: TenantFeature[];
}

export interface AuthenticatedUser {
  userId: string;
  email: string;
  tenantId: string;
  role: UserRole;
  /** What the shop's plan gives; `@RequiresFeature` routes check it (docs/design/chatbot.md § 1) */
  features: TenantFeature[];
  /**
   * Set when the request came with a personal access token instead of a login: the
   * scopes it holds. Routes without `@ApiTokenScopes(...)` refuse such requests.
   */
  apiTokenScopes?: ApiTokenScope[];
  /** The personal access token's id, with apiTokenScopes */
  apiTokenId?: string;
}

/** What a valid personal access token stands for (`AUTH_VALIDATE_API_TOKEN`). */
export interface ApiTokenPrincipal {
  userId: string;
  email: string;
  tenantId: string;
  role: UserRole;
  apiTokenId: string;
  apiTokenScopes: ApiTokenScope[];
  features: TenantFeature[];
}
