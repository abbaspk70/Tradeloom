import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  MESSAGE_PATTERNS,
  CreateSyncResourceDto,
  UpdateSyncResourceDto,
  SERVICES,
} from '@app/shared';
import { ZodQuery } from '../decorators/zod.decorator';
import { SyncResourceQuerySchema } from '@app/shared';
import type { SyncResourceQuery } from '@app/shared';

@Controller('integrations/sync-resources')
@UseGuards(JwtAuthGuard, TenantGuard)
export class SyncResourceController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateSyncResourceDto) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_RESOURCE_CREATE, {
        tenantId,
        dto,
      }),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(SyncResourceQuerySchema) query: SyncResourceQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ALL, {
        tenantId,
        ...query,
      }),
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ONE, {
        tenantId,
        id,
      }),
    );
  }

  @Get('by-resource/:provider/:resourceType/:resourceId/:targetType')
  findByResource(
    @TenantId() tenantId: string,
    @Param('provider') provider: string,
    @Param('resourceType') resourceType: string,
    @Param('resourceId') resourceId: string,
    @Param('targetType') targetType: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_BY_RESOURCE,
        {
          tenantId,
          provider,
          resourceType,
          resourceId,
          targetType,
        },
      ),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSyncResourceDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_RESOURCE_UPDATE, {
        tenantId,
        id,
        dto,
      }),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_RESOURCE_DELETE, {
        tenantId,
        id,
      }),
    );
  }
}
