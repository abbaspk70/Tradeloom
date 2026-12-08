import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@app/shared';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/** The shop's admins (and Tradeloom's operator) */
export const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN];

/** Every signed-in role: overrides a controller's admin-only rule on one route */
export const ALL_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.TENANT_ADMIN,
  UserRole.USER,
];
