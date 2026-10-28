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
  BulkImportServiceTemplatesSchema,
  CreateServiceTemplateSchema,
  MESSAGE_PATTERNS,
  ReorderServiceTemplatesSchema,
  SERVICES,
  UpdateServiceTemplateSchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  BulkImportServiceTemplatesDto,
  CreateServiceTemplateDto,
  ReorderServiceTemplatesDto,
  UpdateServiceTemplateDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';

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
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_TEMPLATE_CREATE, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ALL, {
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
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ONE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  @Get('slug/:slug')
  async findBySlug(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_BY_SLUG, {
        tenantId: user.tenantId,
        slug,
      }),
    );
  }

  @Put('reorder')
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderServiceTemplatesSchema) dto: ReorderServiceTemplatesDto,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_TEMPLATE_REORDER, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateServiceTemplateSchema) dto: UpdateServiceTemplateDto,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_TEMPLATE_UPDATE, {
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
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  @Post('bulk-import')
  async bulkImport(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(BulkImportServiceTemplatesSchema)
    dto: BulkImportServiceTemplatesDto,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_TEMPLATE_BULK_IMPORT, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }
}
