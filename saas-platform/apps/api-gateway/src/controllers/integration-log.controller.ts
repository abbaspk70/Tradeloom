import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  MESSAGE_PATTERNS,
  CreateIntegrationLogDto,
  SERVICES,
} from '@app/shared';

@Controller('integrations/logs')
@UseGuards(JwtAuthGuard, TenantGuard)
export class IntegrationLogController {
  constructor(
    @Inject(SERVICES.INTEGRATION) private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateIntegrationLogDto) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.INTEGRATION_LOG_CREATE, { tenantId, dto }),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @Query('provider') provider?: string,
    @Query('level') level?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_ALL, {
        tenantId,
        provider,
        level,
        limit: limit ? parseInt(limit, 10) : undefined,
        offset: offset ? parseInt(offset, 10) : undefined,
      }),
    );
  }

  @Get('by-resource/:resourceType/:resourceId')
  findByResource(
    @TenantId() tenantId: string,
    @Param('resourceType') resourceType: string,
    @Param('resourceId') resourceId: string,
    @Query('limit') limit?: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_BY_RESOURCE, {
        tenantId,
        resourceType,
        resourceId,
        limit: limit ? parseInt(limit, 10) : undefined,
      }),
    );
  }

  @Delete('cleanup')
  deleteOld(
    @TenantId() tenantId: string,
    @Query('olderThanDays') olderThanDays: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.INTEGRATION_LOG_DELETE_OLD, {
        tenantId,
        olderThanDays: parseInt(olderThanDays, 10) || 30,
      }),
    );
  }
}

