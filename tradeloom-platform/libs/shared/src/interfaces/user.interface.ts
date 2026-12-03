import type { ApiTokenScope } from '@tradeloom/contracts';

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

export interface AuthenticatedUser {
  userId: string;
  email: string;
  tenantId: string;
  role: UserRole;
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
}
