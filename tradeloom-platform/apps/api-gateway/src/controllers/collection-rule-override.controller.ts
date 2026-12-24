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
  CollectionRuleOverrideQuerySchema,
  CreateCollectionRuleOverrideSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UpdateCollectionRuleOverrideSchema,
  sendMessage,
} from '@app/shared';
import type {
  CollectionRuleOverrideQuery,
  CreateCollectionRuleOverrideBody,
  UpdateCollectionRuleOverrideBody,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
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
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.CREATE,
      {
        tenantId,
        dto,
      },
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(CollectionRuleOverrideQuerySchema)
    query: CollectionRuleOverrideQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ALL,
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
      MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ONE,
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
    @ZodBody(UpdateCollectionRuleOverrideSchema)
    dto: UpdateCollectionRuleOverrideBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPDATE,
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
      MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.DELETE,
      {
        tenantId,
        id,
      },
    );
  }
}
