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
import { MESSAGE_PATTERNS, SERVICES } from '@app/shared';
import { ZodQuery } from '../decorators/zod.decorator';
import { ProviderResourceTypeQuerySchema } from '@app/shared';
import type { ProviderResourceTypeQuery } from '@app/shared';

interface CreateSyncTargetConfigDto {
  provider: string;
  resourceType: string;
  resourceTypeKey: string;
  targetType: string;
  templateSuffix?: string | null;
}

interface UpdateSyncTargetConfigDto {
  targetType?: string;
  templateSuffix?: string | null;
}

@Controller('integrations/sync-target-configs')
@UseGuards(JwtAuthGuard, TenantGuard)
export class SyncTargetConfigController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateSyncTargetConfigDto) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.CREATE, {
        tenantId,
        dto,
      }),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(ProviderResourceTypeQuerySchema) query: ProviderResourceTypeQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ALL,
        {
          tenantId,
          ...query,
        },
      ),
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ONE,
        {
          tenantId,
          id,
        },
      ),
    );
  }

  @Get('by-key/:provider/:resourceType/:resourceTypeKey')
  findByResourceTypeKey(
    @TenantId() tenantId: string,
    @Param('provider') provider: string,
    @Param('resourceType') resourceType: string,
    @Param('resourceTypeKey') resourceTypeKey: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_BY_RESOURCE_TYPE_KEY,
        {
          tenantId,
          provider,
          resourceType,
          resourceTypeKey,
        },
      ),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSyncTargetConfigDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPDATE, {
        tenantId,
        id,
        dto,
      }),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.DELETE, {
        tenantId,
        id,
      }),
    );
  }

  @Post('upsert')
  upsert(@TenantId() tenantId: string, @Body() dto: CreateSyncTargetConfigDto) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPSERT, {
        tenantId,
        dto,
      }),
    );
  }
}
