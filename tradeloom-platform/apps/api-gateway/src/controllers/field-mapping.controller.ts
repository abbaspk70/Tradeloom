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
  CreateFieldMappingInSetSchema,
  MESSAGE_PATTERNS,
  ReorderFieldMappingsSchema,
  SERVICES,
  UpdateFieldMappingSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateFieldMappingInSetDto,
  ReorderFieldMappingsDto,
  UpdateFieldMappingDto,
} from '@app/shared';
import { ZodBody } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/mapping-sets/:mappingSetId/field-mappings')
@UseGuards(JwtAuthGuard, TenantGuard)
export class FieldMappingController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @Param('mappingSetId') mappingSetId: string,
    @ZodBody(CreateFieldMappingInSetSchema) data: CreateFieldMappingInSetDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.FIELD_MAPPING_CREATE,
      {
        tenantId,
        data: { ...data, mappingSetId },
      },
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @Param('mappingSetId') mappingSetId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ALL,
      {
        tenantId,
        mappingSetId,
      },
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ONE,
      {
        tenantId,
        id,
      },
    );
  }

  @Put('reorder')
  reorder(
    @TenantId() tenantId: string,
    @Param('mappingSetId') mappingSetId: string,
    @ZodBody(ReorderFieldMappingsSchema) data: ReorderFieldMappingsDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.FIELD_MAPPING_REORDER,
      {
        tenantId,
        mappingSetId,
        data,
      },
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @ZodBody(UpdateFieldMappingSchema) data: UpdateFieldMappingDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.FIELD_MAPPING_UPDATE,
      {
        tenantId,
        id,
        data,
      },
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.FIELD_MAPPING_DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
