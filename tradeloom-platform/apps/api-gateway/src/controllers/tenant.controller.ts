import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Inject,
  ForbiddenException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  CreateTenantSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UpdateTenantSchema,
  UserRole,
  sendMessage,
  apiError,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateTenantDto,
  UpdateTenantDto,
} from '@app/shared';
import { Roles } from '../decorators/roles.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';

// Tenant admins may only act on their own tenant; super admins on any
function assertCanAccessTenant(
  user: AuthenticatedUser | undefined,
  tenantId: string,
): void {
  if (user?.role === UserRole.SUPER_ADMIN) return;
  if (!user || user.tenantId !== tenantId) {
    throw new ForbiddenException(apiError('tenantNotAllowed'));
  }
}

@Controller('tenants')
export class TenantController {
  constructor(
    @Inject(SERVICES.TENANT) private readonly tenantClient: ClientProxy,
  ) {}

  // Shops sign up through POST /auth/signup (owner and approval included); a bare
  // tenant without a user is Tradeloom's operator's to create
  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  async create(@ZodBody(CreateTenantSchema) createTenantDto: CreateTenantDto) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.TENANT_CREATE,
      createTenantDto,
    );
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  async findAll() {
    return sendMessage(this.tenantClient, MESSAGE_PATTERNS.TENANT_FIND_ALL, {});
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
  ) {
    assertCanAccessTenant(user, id);
    return sendMessage(this.tenantClient, MESSAGE_PATTERNS.TENANT_FIND_ONE, {
      id,
    });
  }

  @Get('slug/:slug')
  @Roles(UserRole.SUPER_ADMIN)
  async findBySlug(@Param('slug') slug: string) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.TENANT_FIND_BY_SLUG,
      { slug },
    );
  }

  @Put(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async update(
    @Param('id') id: string,
    @ZodBody(UpdateTenantSchema) updateTenantDto: UpdateTenantDto,
    @CurrentUser() user: AuthenticatedUser | undefined,
  ) {
    assertCanAccessTenant(user, id);
    return sendMessage(this.tenantClient, MESSAGE_PATTERNS.TENANT_UPDATE, {
      id,
      updateTenantDto,
    });
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  async remove(@Param('id') id: string) {
    return sendMessage(this.tenantClient, MESSAGE_PATTERNS.TENANT_DELETE, {
      id,
    });
  }
}
