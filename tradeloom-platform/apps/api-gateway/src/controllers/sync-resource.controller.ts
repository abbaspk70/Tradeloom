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
  CreateSyncResourceSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  SyncResourceQuerySchema,
  UpdateSyncResourceSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateSyncResourceDto,
  SyncResourceQuery,
  UpdateSyncResourceDto,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { ADMIN_ROLES, ALL_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/sync-resources')
@UseGuards(JwtAuthGuard, TenantGuard)
export class SyncResourceController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateSyncResourceSchema) dto: CreateSyncResourceDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_RESOURCE_CREATE,
      {
        tenantId,
        dto,
      },
    );
  }

  @ApiTokenScopes('content:read')
  @Roles(...ALL_ROLES) // Staff drafts with Claude, which reads these
  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(SyncResourceQuerySchema) query: SyncResourceQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ALL,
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
      MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ONE,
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
    @ZodBody(UpdateSyncResourceSchema) dto: UpdateSyncResourceDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_RESOURCE_UPDATE,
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
      MESSAGE_PATTERNS.SYNC_RESOURCE_DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
