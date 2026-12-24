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
  CreateEntityTypeSchema,
  MESSAGE_PATTERNS,
  ReorderEntityTypesSchema,
  SERVICES,
  UpdateEntityTypeSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateEntityTypeDto,
  ReorderEntityTypesDto,
  UpdateEntityTypeDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

@RequiresFeature('catalog')
@Controller('entity-types')
export class EntityTypeController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateEntityTypeSchema) dto: CreateEntityTypeDto,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_TYPE_CREATE, {
      tenantId: user.tenantId,
      dto,
    });
  }

  // The content agent reads the types to give a drafted entity one
  @ApiTokenScopes('content:read')
  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ALL,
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
      MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ONE,
      {
        tenantId: user.tenantId,
        id,
      },
    );
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderEntityTypesSchema) dto: ReorderEntityTypesDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_TYPE_REORDER,
      {
        tenantId: user.tenantId,
        typeIds: dto.typeIds,
      },
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateEntityTypeSchema) dto: UpdateEntityTypeDto,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_TYPE_UPDATE, {
      tenantId: user.tenantId,
      id,
      dto,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_TYPE_DELETE, {
      tenantId: user.tenantId,
      id,
    });
  }
}
