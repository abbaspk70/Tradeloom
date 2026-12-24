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
  CreateSyncTargetConfigSchema,
  MESSAGE_PATTERNS,
  ProviderResourceTypeQuerySchema,
  SERVICES,
  UpdateSyncTargetConfigSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateSyncTargetConfigBody,
  ProviderResourceTypeQuery,
  UpdateSyncTargetConfigBody,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/sync-target-configs')
@UseGuards(JwtAuthGuard, TenantGuard)
export class SyncTargetConfigController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateSyncTargetConfigSchema) dto: CreateSyncTargetConfigBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.CREATE,
      {
        tenantId,
        dto,
      },
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(ProviderResourceTypeQuerySchema) query: ProviderResourceTypeQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ALL,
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
      MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ONE,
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
    @ZodBody(UpdateSyncTargetConfigSchema) dto: UpdateSyncTargetConfigBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPDATE,
      {
        tenantId,
        id,
        dto,
      },
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
