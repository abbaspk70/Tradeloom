import { Controller, Get, Inject, Put } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  MESSAGE_PATTERNS,
  SERVICES,
  SaveBusinessProfileSchema,
  UserRole,
  sendMessage,
} from '@app/shared';
import type { AuthenticatedUser, SaveBusinessProfileDto } from '@app/shared';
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
}
