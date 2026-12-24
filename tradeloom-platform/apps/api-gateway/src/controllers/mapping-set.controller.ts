import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  HttpCode,
  Param,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  CreateMappingSetSchema,
  MappingPreviewSchema,
  MESSAGE_PATTERNS,
  ProviderQuerySchema,
  SERVICES,
  UpdateMappingSetSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateMappingSetDto,
  MappingPreviewDto,
  ProviderQuery,
  UpdateMappingSetDto,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/mapping-sets')
@UseGuards(JwtAuthGuard, TenantGuard)
export class MappingSetController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateMappingSetSchema) data: CreateMappingSetDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_CREATE,
      {
        tenantId,
        data,
      },
    );
  }

  /**
   * POST /integrations/mapping-sets/preview
   * The form's rows (saved or not) applied to one record: the values a sync would send.
   * Writes nothing; POST because the rows are the body.
   */
  @Post('preview')
  @HttpCode(200)
  preview(
    @TenantId() tenantId: string,
    @ZodBody(MappingPreviewSchema) data: MappingPreviewDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_PREVIEW,
      { tenantId, data },
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(ProviderQuerySchema) query: ProviderQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_FIND_ALL,
      {
        tenantId,
        ...query,
      },
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_FIND_ONE,
      {
        tenantId,
        id,
      },
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @ZodBody(UpdateMappingSetSchema) data: UpdateMappingSetDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MAPPING_SET_UPDATE,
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
      MESSAGE_PATTERNS.MAPPING_SET_DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
