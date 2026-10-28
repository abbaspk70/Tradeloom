import {
  Controller,
  Get,
  Post,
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
  CreateIntegrationLogSchema,
  DeleteOldLogsQuerySchema,
  IntegrationLogQuerySchema,
  LimitQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
} from '@app/shared';
import type {
  CreateIntegrationLogDto,
  DeleteOldLogsQuery,
  IntegrationLogQuery,
  LimitQuery,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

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
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.INTEGRATION_LOG_CREATE, {
        tenantId,
        dto,
      }),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(IntegrationLogQuerySchema) query: IntegrationLogQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_ALL, {
        tenantId,
        ...query,
      }),
    );
  }

  @Get('by-resource/:resourceType/:resourceId')
  findByResource(
    @TenantId() tenantId: string,
    @Param('resourceType') resourceType: string,
    @Param('resourceId') resourceId: string,
    @ZodQuery(LimitQuerySchema) query: LimitQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_BY_RESOURCE,
        {
          tenantId,
          resourceType,
          resourceId,
          limit: query.limit,
        },
      ),
    );
  }

  @Delete('cleanup')
  deleteOld(
    @TenantId() tenantId: string,
    @ZodQuery(DeleteOldLogsQuerySchema) query: DeleteOldLogsQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.INTEGRATION_LOG_DELETE_OLD, {
        tenantId,
        olderThanDays: query.olderThanDays,
      }),
    );
  }
}
