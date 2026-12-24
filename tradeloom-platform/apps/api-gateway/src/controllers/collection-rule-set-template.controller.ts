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
  CreateCollectionRuleSetTemplateSchema,
  MESSAGE_PATTERNS,
  ProviderResourceTypeQuerySchema,
  SERVICES,
  UpdateCollectionRuleSetTemplateSchema,
  sendMessage,
} from '@app/shared';
import type {
  CreateCollectionRuleSetTemplateBody,
  ProviderResourceTypeQuery,
  UpdateCollectionRuleSetTemplateBody,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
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
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.CREATE,
      {
        tenantId,
        dto,
      },
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(ProviderResourceTypeQuerySchema) query: ProviderResourceTypeQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ALL,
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
      MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ONE,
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
    @ZodBody(UpdateCollectionRuleSetTemplateSchema)
    dto: UpdateCollectionRuleSetTemplateBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPDATE,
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
      MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
