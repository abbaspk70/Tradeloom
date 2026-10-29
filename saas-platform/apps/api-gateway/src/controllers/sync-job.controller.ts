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
  ProviderQuerySchema,
  SERVICES,
  SyncJobQuerySchema,
  UpdateSyncJobSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateSyncJobDto,
  ProviderQuery,
  SyncJobQuery,
  UpdateSyncJobDto,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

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

  @Get('pending')
  findPending(
    @TenantId() tenantId: string,
    @ZodQuery(ProviderQuerySchema) query: ProviderQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.SYNC_JOB_FIND_PENDING,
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
