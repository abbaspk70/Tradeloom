import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Inject,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  CreateEntityVariantSchema,
  MESSAGE_PATTERNS,
  ReorderEntityVariantsSchema,
  SERVICES,
  UpdateEntityVariantSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateEntityVariantDto,
  ReorderEntityVariantsDto,
  UpdateEntityVariantDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

@RequiresFeature('catalog')
@Controller('entity-variants')
export class EntityVariantController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateEntityVariantSchema) dto: CreateEntityVariantDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_CREATE,
      {
        tenantId: user.tenantId,
        dto,
      },
    );
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_FIND_ALL,
      {
        tenantId: user.tenantId,
      },
    );
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_FIND_ONE,
      {
        tenantId: user.tenantId,
        id,
      },
    );
  }

  @Get(':id/entities')
  async getEntities(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_GET_ENTITIES,
      {
        tenantId: user.tenantId,
        entityVariantId: id,
      },
    );
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderEntityVariantsSchema) dto: ReorderEntityVariantsDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_REORDER,
      {
        tenantId: user.tenantId,
        dto,
      },
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateEntityVariantSchema) dto: UpdateEntityVariantDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_UPDATE,
      {
        tenantId: user.tenantId,
        id,
        dto,
      },
    );
  }

  @Post(':id/entities/:entityId')
  @HttpCode(HttpStatus.OK)
  async linkEntity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') entityVariantId: string,
    @Param('entityId') entityId: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_LINK_ENTITY,
      {
        tenantId: user.tenantId,
        entityId,
        entityVariantId,
      },
    );
  }

  @Delete(':id/entities/:entityId')
  @HttpCode(HttpStatus.OK)
  async unlinkEntity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') entityVariantId: string,
    @Param('entityId') entityId: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_UNLINK_ENTITY,
      {
        tenantId: user.tenantId,
        entityId,
        entityVariantId,
      },
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_VARIANT_DELETE,
      {
        tenantId: user.tenantId,
        id,
      },
    );
  }
}
