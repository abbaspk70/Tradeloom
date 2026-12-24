import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  CreateCustomFieldSchema,
  DeleteQuerySchema,
  MESSAGE_PATTERNS,
  ReorderCustomFieldsSchema,
  SERVICES,
  UpdateCustomFieldSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CreateCustomFieldDto,
  DeleteQuery,
  ReorderCustomFieldsDto,
  UpdateCustomFieldDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Fields the shop adds to repair types and repairs
@RequiresFeature('catalog')
@Controller('custom-fields')
export class CustomFieldController {
  constructor(
    @Inject(SERVICES.SERVICE) private readonly serviceClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateCustomFieldSchema) dto: CreateCustomFieldDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.CUSTOM_FIELD_CREATE,
      { tenantId: user.tenantId, dto },
    );
  }

  @ApiTokenScopes('content:read')
  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.CUSTOM_FIELD_FIND_ALL,
      { tenantId: user.tenantId },
    );
  }

  @Put('reorder')
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderCustomFieldsSchema) dto: ReorderCustomFieldsDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.CUSTOM_FIELD_REORDER,
      { tenantId: user.tenantId, ids: dto.ids },
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateCustomFieldSchema) dto: UpdateCustomFieldDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.CUSTOM_FIELD_UPDATE,
      { tenantId: user.tenantId, id, dto },
    );
  }

  // How many repair types and repairs hold a value, for the delete confirmation
  @Get(':id/usage')
  async usage(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.CUSTOM_FIELD_USAGE,
      { tenantId: user.tenantId, id },
    );
  }

  // A field in use needs ?cascade=true (409 otherwise): its values are cleared
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodQuery(DeleteQuerySchema) query: DeleteQuery,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.CUSTOM_FIELD_DELETE,
      { tenantId: user.tenantId, id, cascade: query.cascade ?? false },
    );
  }
}
