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
  CreateNodeTypeSchema,
  MESSAGE_PATTERNS,
  ReorderNodeTypesSchema,
  SERVICES,
  UpdateNodeTypeSchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateNodeTypeDto,
  ReorderNodeTypesDto,
  UpdateNodeTypeDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';

@Controller('node-types')
export class NodeTypeController {
  constructor(
    @Inject(SERVICES.NODE) private readonly nodeClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateNodeTypeSchema) dto: CreateNodeTypeDto,
  ) {
    return firstValueFrom(
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_TYPE_CREATE, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return firstValueFrom(
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_TYPE_FIND_ALL, {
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
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_TYPE_FIND_ONE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderNodeTypesSchema) dto: ReorderNodeTypesDto,
  ) {
    return firstValueFrom(
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_TYPE_REORDER, {
        tenantId: user.tenantId,
        typeIds: dto.typeIds,
      }),
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateNodeTypeSchema) dto: UpdateNodeTypeDto,
  ) {
    return firstValueFrom(
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_TYPE_UPDATE, {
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
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_TYPE_DELETE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }
}

