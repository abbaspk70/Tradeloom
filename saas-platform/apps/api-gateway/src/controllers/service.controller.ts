import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  BulkImportServicesSchema,
  CreateServiceSchema,
  GenerateServiceRequestSchema,
  MESSAGE_PATTERNS,
  UpdateServiceSchema,
} from '@app/shared';
import type {
  BulkImportServicesDto,
  CreateServiceDto,
  GenerateServiceRequestDto,
  UpdateServiceDto,
} from '@app/shared';
import { ZodBody } from '../decorators/zod.decorator';

@Controller('services')
@UseGuards(JwtAuthGuard, TenantGuard)
export class ServiceController {
  constructor(
    @Inject('SERVICE_SERVICE') private readonly serviceClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateServiceSchema) dto: CreateServiceDto,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_CREATE, {
        tenantId,
        dto,
      }),
    );
  }

  @Get()
  findAll(@TenantId() tenantId: string) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_FIND_ALL, { tenantId }),
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_FIND_ONE, {
        tenantId,
        id,
      }),
    );
  }

  @Get('slug/:slug')
  findBySlug(@TenantId() tenantId: string, @Param('slug') slug: string) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_FIND_BY_SLUG, {
        tenantId,
        slug,
      }),
    );
  }

  @Get('by-entity/:entityId')
  findByEntity(
    @TenantId() tenantId: string,
    @Param('entityId') entityId: string,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_FIND_BY_ENTITY, {
        tenantId,
        entityId,
      }),
    );
  }

  @Get('by-template/:serviceTemplateId')
  findByTemplate(
    @TenantId() tenantId: string,
    @Param('serviceTemplateId') serviceTemplateId: string,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_FIND_BY_TEMPLATE, {
        tenantId,
        serviceTemplateId,
      }),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @ZodBody(UpdateServiceSchema) dto: UpdateServiceDto,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_UPDATE, {
        tenantId,
        id,
        dto,
      }),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_DELETE, {
        tenantId,
        id,
      }),
    );
  }

  @Post('bulk-import')
  bulkImport(
    @TenantId() tenantId: string,
    @ZodBody(BulkImportServicesSchema) dto: BulkImportServicesDto,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_BULK_IMPORT, {
        tenantId,
        dto,
      }),
    );
  }

  @Post('generate')
  generate(
    @TenantId() tenantId: string,
    @ZodBody(GenerateServiceRequestSchema) dto: GenerateServiceRequestDto,
  ) {
    return firstValueFrom(
      this.serviceClient.send(MESSAGE_PATTERNS.SERVICE_GENERATE, {
        tenantId,
        dto,
      }),
    );
  }
}
