import { Controller, Get, Inject, Put } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  MESSAGE_PATTERNS,
  SERVICES,
  SaveBusinessProfileSchema,
  SaveContentGuidelinesSchema,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  SaveBusinessProfileDto,
  SaveContentGuidelinesDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody } from '../decorators/zod.decorator';

// The caller's own shop: its name, contacts, booking link and label language
@Controller('business-profile')
export class BusinessProfileController {
  constructor(
    @Inject(SERVICES.TENANT) private readonly tenantClient: ClientProxy,
  ) {}

  @Get()
  async find(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.BUSINESS_PROFILE_GET,
      { tenantId: user.tenantId },
    );
  }

  @Put()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async save(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SaveBusinessProfileSchema) dto: SaveBusinessProfileDto,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.BUSINESS_PROFILE_SAVE,
      { tenantId: user.tenantId, dto },
    );
  }

  // The shop's rules for content work; the content agent reads them before each task
  @ApiTokenScopes('content:read')
  @Get('content-guidelines')
  async findContentGuidelines(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.CONTENT_GUIDELINES_GET,
      { tenantId: user.tenantId },
    );
  }

  @Put('content-guidelines')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async saveContentGuidelines(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(SaveContentGuidelinesSchema) dto: SaveContentGuidelinesDto,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.CONTENT_GUIDELINES_SAVE,
      { tenantId: user.tenantId, dto },
    );
  }
}
