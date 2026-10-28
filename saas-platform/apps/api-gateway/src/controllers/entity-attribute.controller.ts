import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Inject,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import {
  SERVICES,
  MESSAGE_PATTERNS,
  CreateEntityAttributeDto,
  UpdateEntityAttributeDto,
  ReorderEntityAttributesDto,
  CreateAttributeValueDto,
  UpdateAttributeValueDto,
  ReorderAttributeValuesDto,
} from '@app/shared';
import type { AuthenticatedUser } from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';

@Controller('entity-attributes')
export class EntityAttributeController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  // ==================== EntityAttribute Endpoints ====================

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEntityAttributeDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_CREATE, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ALL, {
        tenantId: user.tenantId,
      }),
    );
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ONE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReorderEntityAttributesDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_REORDER, {
        tenantId: user.tenantId,
        attributeIds: dto.attributeIds,
      }),
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateEntityAttributeDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_UPDATE, {
        tenantId: user.tenantId,
        id,
        dto,
      }),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_DELETE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  // ==================== AttributeValue Endpoints ====================

  @Post(':attributeId/values')
  async createValue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @Body() dto: CreateAttributeValueDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_CREATE, {
        tenantId: user.tenantId,
        attributeId,
        dto,
      }),
    );
  }

  @Get(':attributeId/values')
  async findAllValues(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ALL, {
        tenantId: user.tenantId,
        attributeId,
      }),
    );
  }

  @Get(':attributeId/values/:id')
  async findOneValue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @Param('id') id: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ONE, {
        tenantId: user.tenantId,
        attributeId,
        id,
      }),
    );
  }

  @Put(':attributeId/values/reorder')
  @HttpCode(HttpStatus.OK)
  async reorderValues(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @Body() dto: ReorderAttributeValuesDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_REORDER, {
        tenantId: user.tenantId,
        attributeId,
        valueIds: dto.valueIds,
      }),
    );
  }

  @Put(':attributeId/values/:id')
  async updateValue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @Param('id') id: string,
    @Body() dto: UpdateAttributeValueDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_UPDATE, {
        tenantId: user.tenantId,
        attributeId,
        id,
        dto,
      }),
    );
  }

  @Delete(':attributeId/values/:id')
  @HttpCode(HttpStatus.OK)
  async deleteValue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attributeId') attributeId: string,
    @Param('id') id: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_DELETE, {
        tenantId: user.tenantId,
        attributeId,
        id,
      }),
    );
  }
}

