import {
  Controller,
  Get,
  Post,
  Put,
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
import { MESSAGE_PATTERNS, SERVICES } from '@app/shared';

interface CreateCollectionRuleOverrideDto {
  provider: string;
  syncResourceId: string;
  matchPolicy?: string | null;
  rules: unknown;
  isActive?: boolean;
}

interface UpdateCollectionRuleOverrideDto {
  matchPolicy?: string | null;
  rules?: unknown;
  isActive?: boolean;
}

@Controller('integrations/collection-rule-overrides')
@UseGuards(JwtAuthGuard, TenantGuard)
export class CollectionRuleOverrideController {
  constructor(
    @Inject(SERVICES.INTEGRATION) private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateCollectionRuleOverrideDto) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.CREATE, {
        tenantId,
        dto,
      }),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @Query('provider') provider?: string,
    @Query('syncResourceId') syncResourceId?: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ALL, {
        tenantId,
        provider,
        syncResourceId,
      }),
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ONE, {
        tenantId,
        id,
      }),
    );
  }

  @Get('by-sync-resource/:provider/:syncResourceId')
  findBySyncResource(
    @TenantId() tenantId: string,
    @Param('provider') provider: string,
    @Param('syncResourceId') syncResourceId: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_BY_SYNC_RESOURCE, {
        tenantId,
        provider,
        syncResourceId,
      }),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCollectionRuleOverrideDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPDATE, {
        tenantId,
        id,
        dto,
      }),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.DELETE, {
        tenantId,
        id,
      }),
    );
  }

  @Post('upsert')
  upsert(@TenantId() tenantId: string, @Body() dto: CreateCollectionRuleOverrideDto) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPSERT, {
        tenantId,
        dto,
      }),
    );
  }
}

