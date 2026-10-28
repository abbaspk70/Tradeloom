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
  CollectionRuleOverrideQuerySchema,
  CreateCollectionRuleOverrideSchema,
  MESSAGE_PATTERNS,
  ProviderSchema,
  SERVICES,
  UpdateCollectionRuleOverrideSchema,
} from '@app/shared';
import type {
  CollectionRuleOverrideQuery,
  CreateCollectionRuleOverrideBody,
  Provider,
  UpdateCollectionRuleOverrideBody,
} from '@app/shared';
import { ZodBody, ZodParam, ZodQuery } from '../decorators/zod.decorator';

@Controller('integrations/collection-rule-overrides')
@UseGuards(JwtAuthGuard, TenantGuard)
export class CollectionRuleOverrideController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateCollectionRuleOverrideSchema)
    dto: CreateCollectionRuleOverrideBody,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.CREATE,
        {
          tenantId,
          dto,
        },
      ),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(CollectionRuleOverrideQuerySchema)
    query: CollectionRuleOverrideQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ALL,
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
        MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ONE,
        {
          tenantId,
          id,
        },
      ),
    );
  }

  @Get('by-sync-resource/:provider/:syncResourceId')
  findBySyncResource(
    @TenantId() tenantId: string,
    @ZodParam('provider', ProviderSchema) provider: Provider,
    @Param('syncResourceId') syncResourceId: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_BY_SYNC_RESOURCE,
        {
          tenantId,
          provider,
          syncResourceId,
        },
      ),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @ZodBody(UpdateCollectionRuleOverrideSchema)
    dto: UpdateCollectionRuleOverrideBody,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPDATE,
        {
          tenantId,
          id,
          dto,
        },
      ),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.DELETE,
        {
          tenantId,
          id,
        },
      ),
    );
  }

  @Post('upsert')
  upsert(
    @TenantId() tenantId: string,
    @ZodBody(CreateCollectionRuleOverrideSchema)
    dto: CreateCollectionRuleOverrideBody,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPSERT,
        {
          tenantId,
          dto,
        },
      ),
    );
  }
}
