import { Controller, Get, Param, Inject, UseGuards } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  MESSAGE_PATTERNS,
  ProviderSchema,
  SERVICES,
  sendMessage,
} from '@app/shared';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { TenantGuard } from '../guards/tenant.guard';
import { TenantId } from '../decorators/tenant.decorator';
import { ZodParam } from '../decorators/zod.decorator';
import type { Provider } from '@app/shared';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/providers')
export class ProviderMetadataController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  /**
   * GET /integrations/providers
   * Get all available providers
   */
  @Get()
  async getAllProviders() {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.PROVIDER_GET_ALL,
      {},
    );
  }

  /**
   * GET /integrations/providers/:provider/target-types
   * Get target types for a provider
   */
  @Get(':provider/target-types')
  async getTargetTypes(
    @ZodParam('provider', ProviderSchema) provider: Provider,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.PROVIDER_GET_TARGET_TYPES,
      {
        provider,
      },
    );
  }

  /**
   * GET /integrations/providers/:provider/target-types/:targetType/fields
   * Get fields for a specific target type
   */
  @Get(':provider/target-types/:targetType/fields')
  async getTargetFields(
    @ZodParam('provider', ProviderSchema) provider: Provider,
    @Param('targetType') targetType: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.PROVIDER_GET_TARGET_FIELDS,
      {
        provider,
        targetType,
      },
    );
  }

  /**
   * GET /integrations/providers/:provider/transformers
   * Get transformers for a provider
   */
  @Get(':provider/transformers')
  async getTransformers(
    @ZodParam('provider', ProviderSchema) provider: Provider,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.PROVIDER_GET_TRANSFORMERS,
      {
        provider,
      },
    );
  }

  /**
   * GET /integrations/providers/:provider/credential-schema
   * Get credential schema for a provider
   */
  @Get(':provider/credential-schema')
  async getCredentialSchema(
    @ZodParam('provider', ProviderSchema) provider: Provider,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.PROVIDER_GET_CREDENTIAL_SCHEMA,
      { provider },
    );
  }

  /**
   * GET /integrations/providers/connections/:connectionId/target-types/:targetType/subtypes
   * Get dynamic subtypes for a target type (e.g., metaobject types from Shopify)
   * Requires authentication and uses the connection's credentials
   */
  @Get('connections/:connectionId/target-types/:targetType/subtypes')
  @UseGuards(JwtAuthGuard, TenantGuard)
  async getTargetSubtypes(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
    @Param('targetType') targetType: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.PROVIDER_GET_TARGET_SUBTYPES,
      {
        tenantId,
        connectionId,
        targetType,
      },
    );
  }

  /**
   * GET /integrations/providers/connections/:connectionId/target-types/:targetType/subtypes/:subtype/fields
   * Get fields for a dynamic subtype (e.g., fields for a specific metaobject type)
   * Requires authentication and uses the connection's credentials
   */
  @Get(
    'connections/:connectionId/target-types/:targetType/subtypes/:subtype/fields',
  )
  @UseGuards(JwtAuthGuard, TenantGuard)
  async getTargetSubtypeFields(
    @TenantId() tenantId: string,
    @Param('connectionId') connectionId: string,
    @Param('targetType') targetType: string,
    @Param('subtype') subtype: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.PROVIDER_GET_TARGET_SUBTYPE_FIELDS,
      {
        tenantId,
        connectionId,
        targetType,
        subtype,
      },
    );
  }
}
