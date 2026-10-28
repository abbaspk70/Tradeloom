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
  CreateCollectionRuleSetTemplateSchema,
  MESSAGE_PATTERNS,
  ProviderResourceTypeQuerySchema,
  ProviderSchema,
  SERVICES,
  UpdateCollectionRuleSetTemplateSchema,
} from '@app/shared';
import type {
  CreateCollectionRuleSetTemplateBody,
  Provider,
  ProviderResourceTypeQuery,
  UpdateCollectionRuleSetTemplateBody,
} from '@app/shared';
import { ZodBody, ZodParam, ZodQuery } from '../decorators/zod.decorator';

@Controller('integrations/collection-rule-set-templates')
@UseGuards(JwtAuthGuard, TenantGuard)
export class CollectionRuleSetTemplateController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateCollectionRuleSetTemplateSchema)
    dto: CreateCollectionRuleSetTemplateBody,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.CREATE,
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
    @ZodQuery(ProviderResourceTypeQuerySchema) query: ProviderResourceTypeQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ALL,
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
        MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ONE,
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
        MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_BY_RESOURCE_TYPE_KEY,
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
    @ZodBody(UpdateCollectionRuleSetTemplateSchema)
    dto: UpdateCollectionRuleSetTemplateBody,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPDATE,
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
        MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.DELETE,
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
    @ZodBody(CreateCollectionRuleSetTemplateSchema)
    dto: CreateCollectionRuleSetTemplateBody,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPSERT,
        {
          tenantId,
          dto,
        },
      ),
    );
  }
}
