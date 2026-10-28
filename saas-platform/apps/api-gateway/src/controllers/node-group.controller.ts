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
  CreateNodeGroupSchema,
  MESSAGE_PATTERNS,
  ReorderNodeGroupsSchema,
  SERVICES,
  UpdateNodeGroupSchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateNodeGroupDto,
  ReorderNodeGroupsDto,
  UpdateNodeGroupDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';

@Controller('node-groups')
export class NodeGroupController {
  constructor(
    @Inject(SERVICES.NODE) private readonly nodeClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateNodeGroupSchema) dto: CreateNodeGroupDto,
  ) {
    return firstValueFrom(
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_GROUP_CREATE, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return firstValueFrom(
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_GROUP_FIND_ALL, {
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
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_GROUP_FIND_ONE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderNodeGroupsSchema) dto: ReorderNodeGroupsDto,
  ) {
    return firstValueFrom(
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_GROUP_REORDER, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateNodeGroupSchema) dto: UpdateNodeGroupDto,
  ) {
    return firstValueFrom(
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_GROUP_UPDATE, {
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
      this.nodeClient.send(MESSAGE_PATTERNS.NODE_GROUP_DELETE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }
}

