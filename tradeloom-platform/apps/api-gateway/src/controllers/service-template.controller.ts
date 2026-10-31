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
  BulkImportServiceTemplatesSchema,
  CreateServiceTemplateSchema,
  MESSAGE_PATTERNS,
  ReorderServiceTemplatesSchema,
  SERVICES,
  UpdateServiceTemplateSchema,
  sendMessage,
  DeleteQuerySchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  BulkImportServiceTemplatesDto,
  CreateServiceTemplateDto,
  ReorderServiceTemplatesDto,
  UpdateServiceTemplateDto,
  DeleteQuery,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

@Controller('service-templates')
export class ServiceTemplateController {
  constructor(
    @Inject(SERVICES.SERVICE) private readonly serviceClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateServiceTemplateSchema) dto: CreateServiceTemplateDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_CREATE,
      {
        tenantId: user.tenantId,
        dto,
      },
    );
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ALL,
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
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ONE,
      {
        tenantId: user.tenantId,
        id,
      },
    );
  }

  @Get('slug/:slug')
  async findBySlug(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_BY_SLUG,
      {
        tenantId: user.tenantId,
        slug,
      },
    );
  }

  @Put('reorder')
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderServiceTemplatesSchema) dto: ReorderServiceTemplatesDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_REORDER,
      {
        tenantId: user.tenantId,
        dto,
      },
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateServiceTemplateSchema) dto: UpdateServiceTemplateDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_UPDATE,
      {
        tenantId: user.tenantId,
        id,
        dto,
      },
    );
  }

  // What the delete would also remove or unlink, for the confirm dialog
  @Get(':id/delete-impact')
  async deleteImpact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE_IMPACT,
      { tenantId: user.tenantId, id },
    );
  }

  // A delete that would remove or unlink other records needs ?cascade=true (409 otherwise)
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodQuery(DeleteQuerySchema) query: DeleteQuery,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE,
      {
        tenantId: user.tenantId,
        id,
        cascade: query.cascade ?? false,
      },
    );
  }

  @Post('bulk-import')
  async bulkImport(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(BulkImportServiceTemplatesSchema)
    dto: BulkImportServiceTemplatesDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_TEMPLATE_BULK_IMPORT,
      {
        tenantId: user.tenantId,
        dto,
      },
    );
  }
}
