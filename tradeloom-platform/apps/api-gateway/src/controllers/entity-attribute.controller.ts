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
  CreateAttributeValueSchema,
  CreateEntityAttributeSchema,
  ImportEntityAttributesSchema,
  MESSAGE_PATTERNS,
  ReorderAttributeValuesSchema,
  ReorderEntityAttributesSchema,
  SERVICES,
  UpdateAttributeValueSchema,
  UpdateEntityAttributeSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateAttributeValueDto,
  CreateEntityAttributeDto,
  ImportEntityAttributesDto,
  ReorderAttributeValuesDto,
  ReorderEntityAttributesDto,
  UpdateAttributeValueDto,
  UpdateEntityAttributeDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

@RequiresFeature('catalog')
@Controller('entity-attributes')
export class EntityAttributeController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  // ==================== EntityAttribute Endpoints ====================

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateEntityAttributeSchema) dto: CreateEntityAttributeDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_CREATE,
      {
        tenantId: user.tenantId,
        dto,
      },
    );
  }

  // A CSV of attributes and values: adds what the tenant lacks (dryRun: the plan only)
  @Post('import')
  @HttpCode(HttpStatus.OK)
  async import(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ImportEntityAttributesSchema) dto: ImportEntityAttributesDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_IMPORT,
      {
        tenantId: user.tenantId,
        dto,
      },
    );
  }

  // The content agent reads attributes and their values to draft an entity's values
  @ApiTokenScopes('content:read')
  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ALL,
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
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ONE,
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
    @ZodBody(ReorderEntityAttributesSchema) dto: ReorderEntityAttributesDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_REORDER,
      {
        tenantId: user.tenantId,
        attributeIds: dto.attributeIds,
      },
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateEntityAttributeSchema) dto: UpdateEntityAttributeDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_UPDATE,
      {
        tenantId: user.tenantId,
        id,
        dto,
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
      MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_DELETE,
      {
        tenantId: user.tenantId,
        id,
      },
    );
  }

  // ==================== AttributeValue Endpoints ====================

  @Post(':attributeId/values')
  async createValue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @ZodBody(CreateAttributeValueSchema) dto: CreateAttributeValueDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ATTRIBUTE_VALUE_CREATE,
      {
        tenantId: user.tenantId,
        attributeId,
        dto,
      },
    );
  }

  @Get(':attributeId/values')
  async findAllValues(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ALL,
      {
        tenantId: user.tenantId,
        attributeId,
      },
    );
  }

  @Get(':attributeId/values/:id')
  async findOneValue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ONE,
      {
        tenantId: user.tenantId,
        attributeId,
        id,
      },
    );
  }

  @Put(':attributeId/values/reorder')
  @HttpCode(HttpStatus.OK)
  async reorderValues(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @ZodBody(ReorderAttributeValuesSchema) dto: ReorderAttributeValuesDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ATTRIBUTE_VALUE_REORDER,
      {
        tenantId: user.tenantId,
        attributeId,
        valueIds: dto.valueIds,
      },
    );
  }

  @Put(':attributeId/values/:id')
  async updateValue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @Param('id') id: string,
    @ZodBody(UpdateAttributeValueSchema) dto: UpdateAttributeValueDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ATTRIBUTE_VALUE_UPDATE,
      {
        tenantId: user.tenantId,
        attributeId,
        id,
        dto,
      },
    );
  }

  @Delete(':attributeId/values/:id')
  @HttpCode(HttpStatus.OK)
  async deleteValue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ATTRIBUTE_VALUE_DELETE,
      {
        tenantId: user.tenantId,
        attributeId,
        id,
      },
    );
  }
}
