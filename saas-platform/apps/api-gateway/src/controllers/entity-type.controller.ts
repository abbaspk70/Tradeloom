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
  CreateEntityTypeSchema,
  MESSAGE_PATTERNS,
  ReorderEntityTypesSchema,
  SERVICES,
  UpdateEntityTypeSchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateEntityTypeDto,
  ReorderEntityTypesDto,
  UpdateEntityTypeDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';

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
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_TYPE_CREATE, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ALL, {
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
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ONE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderEntityTypesSchema) dto: ReorderEntityTypesDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_TYPE_REORDER, {
        tenantId: user.tenantId,
        typeIds: dto.typeIds,
      }),
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateEntityTypeSchema) dto: UpdateEntityTypeDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_TYPE_UPDATE, {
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
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_TYPE_DELETE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }
}

