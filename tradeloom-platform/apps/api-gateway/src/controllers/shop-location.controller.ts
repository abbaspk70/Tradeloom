import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  CreateShopLocationSchema,
  MESSAGE_PATTERNS,
  ReorderShopLocationsSchema,
  SERVICES,
  UpdateShopLocationSchema,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateShopLocationDto,
  ReorderShopLocationsDto,
  UpdateShopLocationDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody } from '../decorators/zod.decorator';

// The caller's shop locations: addresses, contacts and opening hours
@Controller('locations')
export class ShopLocationController {
  constructor(
    @Inject(SERVICES.TENANT) private readonly tenantClient: ClientProxy,
  ) {}

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.SHOP_LOCATION_FIND_ALL,
      { tenantId: user.tenantId },
    );
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateShopLocationSchema) dto: CreateShopLocationDto,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.SHOP_LOCATION_CREATE,
      { tenantId: user.tenantId, dto },
    );
  }

  @Put('reorder')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderShopLocationsSchema) dto: ReorderShopLocationsDto,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.SHOP_LOCATION_REORDER,
      { tenantId: user.tenantId, ids: dto.ids },
    );
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.SHOP_LOCATION_FIND_ONE,
      { tenantId: user.tenantId, id },
    );
  }

  @Put(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateShopLocationSchema) dto: UpdateShopLocationDto,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.SHOP_LOCATION_UPDATE,
      { tenantId: user.tenantId, id, dto },
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.SHOP_LOCATION_DELETE,
      { tenantId: user.tenantId, id },
    );
  }
}
