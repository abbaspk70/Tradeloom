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

import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  BulkImportServicesSchema,
  BulkUpdateServicesSchema,
  CoverageEntityQuerySchema,
  CreateServiceSchema,
  GenerateServiceRequestSchema,
  RenameServicesSchema,
  MESSAGE_PATTERNS,
  ServiceQuerySchema,
  UpdateServiceSchema,
  sendMessage,
} from '@app/shared';
import type {
  BulkImportServicesDto,
  BulkUpdateServicesDto,
  CoverageEntityQuery,
  CreateServiceDto,
  GenerateServiceRequestDto,
  RenameServicesDto,
  ServiceQuery,
  UpdateServiceDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

@RequiresFeature('catalog')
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
    return sendMessage(this.serviceClient, MESSAGE_PATTERNS.SERVICE_CREATE, {
      tenantId,
      dto,
    });
  }

  @ApiTokenScopes('content:read')
  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(ServiceQuerySchema) query: ServiceQuery,
  ) {
    return sendMessage(this.serviceClient, MESSAGE_PATTERNS.SERVICE_FIND_ALL, {
      tenantId,
      ...query,
    });
  }

  // Which entities offer services: totals per top-level entity and service type, pages without services
  @Get('coverage')
  coverage(@TenantId() tenantId: string) {
    return sendMessage(this.serviceClient, MESSAGE_PATTERNS.SERVICE_COVERAGE, {
      tenantId,
    });
  }

  @Get('coverage/entities')
  coverageEntities(
    @TenantId() tenantId: string,
    @ZodQuery(CoverageEntityQuerySchema) query: CoverageEntityQuery,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_COVERAGE_ENTITIES,
      { tenantId, ...query },
    );
  }

  @ApiTokenScopes('content:read')
  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(this.serviceClient, MESSAGE_PATTERNS.SERVICE_FIND_ONE, {
      tenantId,
      id,
    });
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @ZodBody(UpdateServiceSchema) dto: UpdateServiceDto,
  ) {
    return sendMessage(this.serviceClient, MESSAGE_PATTERNS.SERVICE_UPDATE, {
      tenantId,
      id,
      dto,
    });
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(this.serviceClient, MESSAGE_PATTERNS.SERVICE_DELETE, {
      tenantId,
      id,
    });
  }

  @Post('bulk-import')
  bulkImport(
    @TenantId() tenantId: string,
    @ZodBody(BulkImportServicesSchema) dto: BulkImportServicesDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_BULK_IMPORT,
      {
        tenantId,
        dto,
      },
    );
  }

  @Post('bulk-update')
  bulkUpdate(
    @TenantId() tenantId: string,
    @ZodBody(BulkUpdateServicesSchema) dto: BulkUpdateServicesDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_BULK_UPDATE,
      { tenantId, dto },
    );
  }

  // Name the services of a type or a device from their type's pattern again
  @Post('rename/preview')
  renamePreview(
    @TenantId() tenantId: string,
    @ZodBody(RenameServicesSchema) dto: RenameServicesDto,
  ) {
    return sendMessage(
      this.serviceClient,
      MESSAGE_PATTERNS.SERVICE_RENAME_PREVIEW,
      { tenantId, dto },
    );
  }

  @Post('rename')
  rename(
    @TenantId() tenantId: string,
    @ZodBody(RenameServicesSchema) dto: RenameServicesDto,
  ) {
    return sendMessage(this.serviceClient, MESSAGE_PATTERNS.SERVICE_RENAME, {
      tenantId,
      dto,
    });
  }

  @Post('generate')
  generate(
    @TenantId() tenantId: string,
    @ZodBody(GenerateServiceRequestSchema) dto: GenerateServiceRequestDto,
  ) {
    return sendMessage(this.serviceClient, MESSAGE_PATTERNS.SERVICE_GENERATE, {
      tenantId,
      dto,
    });
  }
}
