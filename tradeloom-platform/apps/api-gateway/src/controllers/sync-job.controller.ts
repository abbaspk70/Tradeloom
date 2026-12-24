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
  CreateSyncJobSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  SyncJobQuerySchema,
  UpdateSyncJobSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateSyncJobDto,
  SyncJobQuery,
  UpdateSyncJobDto,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/sync-jobs')
@UseGuards(JwtAuthGuard, TenantGuard)
export class SyncJobController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateSyncJobSchema) dto: CreateSyncJobDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_JOB_CREATE,
      {
        tenantId,
        dto,
      },
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(SyncJobQuerySchema) query: SyncJobQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_JOB_FIND_ALL,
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
      MESSAGE_PATTERNS.SYNC_JOB_FIND_ONE,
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
    @ZodBody(UpdateSyncJobSchema) dto: UpdateSyncJobDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_JOB_UPDATE,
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
      MESSAGE_PATTERNS.SYNC_JOB_DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
