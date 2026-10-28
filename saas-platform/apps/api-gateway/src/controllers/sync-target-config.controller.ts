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
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  CreateSyncTargetConfigSchema,
  MESSAGE_PATTERNS,
  ProviderResourceTypeQuerySchema,
  ProviderSchema,
  SERVICES,
  UpdateSyncTargetConfigSchema,
} from '@app/shared';
import type {
  CreateSyncTargetConfigBody,
  Provider,
  ProviderResourceTypeQuery,
  UpdateSyncTargetConfigBody,
} from '@app/shared';
import { ZodBody, ZodParam, ZodQuery } from '../decorators/zod.decorator';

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
    @ZodParam('provider', ProviderSchema) provider: Provider,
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
    @ZodBody(UpdateSyncTargetConfigSchema) dto: UpdateSyncTargetConfigBody,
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
  upsert(
    @TenantId() tenantId: string,
    @ZodBody(CreateSyncTargetConfigSchema) dto: CreateSyncTargetConfigBody,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPSERT, {
        tenantId,
        dto,
      }),
    );
  }
}
