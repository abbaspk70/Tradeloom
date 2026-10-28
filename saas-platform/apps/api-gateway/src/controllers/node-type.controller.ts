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
  CreateNodeTypeDto,
  UpdateNodeTypeDto,
  ReorderNodeTypesDto,
} from '@app/shared';
import type { AuthenticatedUser } from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';

@Controller('node-types')
export class NodeTypeController {
  constructor(
    @Inject(SERVICES.NODE) private readonly nodeClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateNodeTypeDto,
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
    @Body() dto: ReorderNodeTypesDto,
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
    @Body() dto: UpdateNodeTypeDto,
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

