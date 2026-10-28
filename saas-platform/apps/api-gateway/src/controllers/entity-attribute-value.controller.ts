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
import { firstValueFrom } from 'rxjs';
import {
  MESSAGE_PATTERNS,
  SERVICES,
  SetEntityAttributeValueSchema,
  SetEntityAttributeValuesSchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  SetEntityAttributeValueDto,
  SetEntityAttributeValuesDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';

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
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_GET, {
        tenantId: user.tenantId,
        entityId,
      }),
    );
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  async setEntityAttributes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
    @ZodBody(SetEntityAttributeValuesSchema) dto: SetEntityAttributeValuesDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_SET, {
        tenantId: user.tenantId,
        entityId,
        attributeValueIds: dto.attributeValueIds,
      }),
    );
  }

  @Post()
  async addEntityAttribute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
    @ZodBody(SetEntityAttributeValueSchema) dto: SetEntityAttributeValueDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_ADD, {
        tenantId: user.tenantId,
        entityId,
        attributeValueId: dto.attributeValueId,
      }),
    );
  }

  @Delete(':attributeValueId')
  @HttpCode(HttpStatus.OK)
  async removeEntityAttribute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
    @Param('attributeValueId') attributeValueId: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_REMOVE, {
        tenantId: user.tenantId,
        entityId,
        attributeValueId,
      }),
    );
  }
}

