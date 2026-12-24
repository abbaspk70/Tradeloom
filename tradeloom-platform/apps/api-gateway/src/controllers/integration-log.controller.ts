import {
  Controller,
  Get,
  Post,
  Delete,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  CreateIntegrationLogSchema,
  DeleteOldLogsQuerySchema,
  IntegrationLogQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
  sendMessage,
} from '@app/shared';
import type {
  CreateIntegrationLogDto,
  DeleteOldLogsQuery,
  IntegrationLogQuery,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/logs')
@UseGuards(JwtAuthGuard, TenantGuard)
export class IntegrationLogController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateIntegrationLogSchema) dto: CreateIntegrationLogDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.INTEGRATION_LOG_CREATE,
      {
        tenantId,
        dto,
      },
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(IntegrationLogQuerySchema) query: IntegrationLogQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_ALL,
      {
        tenantId,
        ...query,
      },
    );
  }

  @Delete('cleanup')
  deleteOld(
    @TenantId() tenantId: string,
    @ZodQuery(DeleteOldLogsQuerySchema) query: DeleteOldLogsQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.INTEGRATION_LOG_DELETE_OLD,
      {
        tenantId,
        olderThanDays: query.olderThanDays,
      },
    );
  }
}
