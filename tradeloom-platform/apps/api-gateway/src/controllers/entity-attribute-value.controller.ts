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
  EntityAttributeValuesQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
  SetEntityAttributeValueSchema,
  SetEntityAttributeValuesSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  EntityAttributeValuesQuery,
  SetEntityAttributeValueDto,
  SetEntityAttributeValuesDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

@RequiresFeature('catalog')
@Controller('entities/:entityId/attributes')
export class EntityAttributeValueController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  @Get()
  async getEntityAttributes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_GET,
      {
        tenantId: user.tenantId,
        entityId,
      },
    );
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  async setEntityAttributes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
    @ZodBody(SetEntityAttributeValuesSchema) dto: SetEntityAttributeValuesDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_SET,
      {
        tenantId: user.tenantId,
        entityId,
        attributeValueIds: dto.attributeValueIds,
      },
    );
  }

  @Post()
  async addEntityAttribute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
    @ZodBody(SetEntityAttributeValueSchema) dto: SetEntityAttributeValueDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_ADD,
      {
        tenantId: user.tenantId,
        entityId,
        attributeValueId: dto.attributeValueId,
      },
    );
  }

  @Delete(':attributeValueId')
  @HttpCode(HttpStatus.OK)
  async removeEntityAttribute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
    @Param('attributeValueId') attributeValueId: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_REMOVE,
      {
        tenantId: user.tenantId,
        entityId,
        attributeValueId,
      },
    );
  }
}

// The values of several entities in one request (the entity CSV export)
@RequiresFeature('catalog')
@Controller('entity-attribute-values')
export class EntityAttributeValuesController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  // The content agent reads a sibling entity's values to copy them
  @ApiTokenScopes('content:read')
  @Get()
  async findForEntities(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(EntityAttributeValuesQuerySchema)
    query: EntityAttributeValuesQuery,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_FIND_FOR_ENTITIES,
      { tenantId: user.tenantId, entityIds: query.entityIds },
    );
  }
}
