import { Controller, Get, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  SERVICES,
  MESSAGE_PATTERNS,
  SyncableResourceTypeSchema,
  sendMessage,
} from '@app/shared';
import type { AuthenticatedUser, SyncableResourceType } from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodParam } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/resource-types')
export class ResourceTypeController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
    @Inject(SERVICES.NODE) private readonly nodeClient: ClientProxy,
  ) {}

  /**
   * GET /integrations/resource-types
   * Get all available resource types (entity, node, service)
   */
  @Get()
  async getAllResourceTypes() {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.RESOURCE_TYPE_GET_ALL,
      {},
    );
  }

  /**
   * GET /integrations/resource-types/:resourceType/fields
   * Get source fields for a resource type
   */
  @Get(':resourceType/fields')
  async getSourceFields(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParam('resourceType', SyncableResourceTypeSchema)
    resourceType: SyncableResourceType,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.RESOURCE_TYPE_GET_FIELDS,
      {
        tenantId: user.tenantId,
        resourceType,
      },
    );
  }

  /**
   * GET /integrations/resource-types/:resourceType/keys
   * Get resource type keys based on the resource type
   * - entity -> entity_types table (key/label)
   * - node -> node_types table (key/label)
   * - service -> empty (services don't have types, they use service templates)
   */
  @Get(':resourceType/keys')
  async getResourceTypeKeys(
    @CurrentUser() user: AuthenticatedUser,
    @ZodParam('resourceType', SyncableResourceTypeSchema)
    resourceType: SyncableResourceType,
  ) {
    switch (resourceType) {
      case 'entity': {
        const entityTypes = await sendMessage(
          this.entityClient,
          MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ALL,
          {
            tenantId: user.tenantId,
          },
        );
        return entityTypes.map((et) => ({
          key: et.key,
          label: et.label,
        }));
      }

      case 'node': {
        const nodeTypes = await sendMessage(
          this.nodeClient,
          MESSAGE_PATTERNS.NODE_TYPE_FIND_ALL,
          {
            tenantId: user.tenantId,
          },
        );
        return nodeTypes.map((nt) => ({
          key: nt.key,
          label: nt.label,
        }));
      }

      case 'service':
        // Services use service templates, not a separate type table
        // Return empty array as services are categorized by template, not type
        return [];
    }
  }
}
