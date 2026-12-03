import { Controller, Delete, Get, Inject, Param, Post } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  CreateApiTokenSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UserRole,
  sendMessage,
} from '@app/shared';
import type { AuthenticatedUser, CreateApiTokenDto } from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody } from '../decorators/zod.decorator';

/**
 * Personal access tokens of the caller's tenant (docs/design/content-agent.md).
 * Admins only; no `@ApiTokenScopes`, so a token can never manage tokens.
 */
@Controller('auth/api-tokens')
@Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
export class ApiTokenController {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_API_TOKEN_FIND_ALL,
      { tenantId: user.tenantId },
    );
  }

  /** The response holds the token itself; it is never shown again. */
  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateApiTokenSchema) dto: CreateApiTokenDto,
  ) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_API_TOKEN_CREATE,
      {
        tenantId: user.tenantId,
        userId: user.userId,
        dto,
      },
    );
  }

  @Delete(':id')
  async revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_API_TOKEN_REVOKE,
      {
        tenantId: user.tenantId,
        id,
      },
    );
  }
}
