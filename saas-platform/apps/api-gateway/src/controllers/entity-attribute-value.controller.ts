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
  SetEntityAttributeValuesDto,
  SetEntityAttributeValueDto,
} from '@app/shared';
import type { AuthenticatedUser } from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';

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
    @Body() dto: SetEntityAttributeValuesDto,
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
    @Body() dto: SetEntityAttributeValueDto,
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

