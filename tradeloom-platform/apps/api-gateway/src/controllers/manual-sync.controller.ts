import { Controller, Post, Param, UseGuards, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  MESSAGE_PATTERNS,
  SERVICES,
  SyncableResourceTypeSchema,
  sendMessage,
} from '@app/shared';
import { ZodBody, ZodParam } from '../decorators/zod.decorator';
import {
  ForceRebuildRelationshipsBodySchema,
  RetryRelationshipsBodySchema,
  SyncAllEntitiesBodySchema,
  SyncAllNodesBodySchema,
  SyncAllServicesBodySchema,
  SyncBulkBodySchema,
} from '@app/shared';
import type {
  ForceRebuildRelationshipsBody,
  RetryRelationshipsBody,
  SyncAllEntitiesBody,
  SyncAllNodesBody,
  SyncAllServicesBody,
  SyncBulkBody,
  SyncableResourceType,
} from '@app/shared';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/manual-sync')
@UseGuards(JwtAuthGuard, TenantGuard)
export class ManualSyncController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  /**
   * Sync a single entity
   * POST /integrations/manual-sync/entity/:id
   */
  @Post('entity/:id')
  syncEntity(@TenantId() tenantId: string, @Param('id') entityId: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_ENTITY,
      {
        tenantId,
        entityId,
      },
    );
  }

  /**
   * Sync a single node
   * POST /integrations/manual-sync/node/:id
   */
  @Post('node/:id')
  syncNode(@TenantId() tenantId: string, @Param('id') nodeId: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_NODE,
      {
        tenantId,
        nodeId,
      },
    );
  }

  /**
   * Sync a single service
   * POST /integrations/manual-sync/service/:id
   */
  @Post('service/:id')
  syncService(@TenantId() tenantId: string, @Param('id') serviceId: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_SERVICE,
      {
        tenantId,
        serviceId,
      },
    );
  }

  /**
   * Sync a single location
   * POST /integrations/manual-sync/location/:id
   */
  @Post('location/:id')
  syncLocation(@TenantId() tenantId: string, @Param('id') locationId: string) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_LOCATION,
      { tenantId, locationId },
    );
  }

  /**
   * Sync one device's trade-in entry (the device's entity id)
   * POST /integrations/manual-sync/trade-in/:entityId
   */
  @Post('trade-in/:entityId')
  syncTradeIn(
    @TenantId() tenantId: string,
    @Param('entityId') entityId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_TRADE_IN,
      { tenantId, entityId },
    );
  }

  /**
   * Sync all resources of a specific type
   * POST /integrations/manual-sync/bulk/:resourceType
   */
  @Post('bulk/:resourceType')
  syncBulk(
    @TenantId() tenantId: string,
    @ZodParam('resourceType', SyncableResourceTypeSchema)
    resourceType: SyncableResourceType,
    @ZodBody(SyncBulkBodySchema) body: SyncBulkBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_BULK,
      {
        tenantId,
        resourceType,
        options: body,
      },
    );
  }

  /**
   * Sync all entities
   * POST /integrations/manual-sync/entities
   */
  @Post('entities')
  syncAllEntities(
    @TenantId() tenantId: string,
    @ZodBody(SyncAllEntitiesBodySchema) body: SyncAllEntitiesBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_ALL_ENTITIES,
      {
        tenantId,
        entityTypeKey: body.entityTypeKey,
      },
    );
  }

  /**
   * Sync all nodes
   * POST /integrations/manual-sync/nodes
   */
  @Post('nodes')
  syncAllNodes(
    @TenantId() tenantId: string,
    @ZodBody(SyncAllNodesBodySchema) body: SyncAllNodesBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_ALL_NODES,
      {
        tenantId,
        nodeTypeKey: body.nodeTypeKey,
      },
    );
  }

  /**
   * Sync all services
   * POST /integrations/manual-sync/services
   */
  @Post('services')
  syncAllServices(
    @TenantId() tenantId: string,
    @ZodBody(SyncAllServicesBodySchema) body: SyncAllServicesBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_ALL_SERVICES,
      {
        tenantId,
        serviceTemplateKey: body.serviceTemplateKey,
      },
    );
  }

  /**
   * Retry building relationships for resources with pending relationships
   *
   * Use this after syncing multiple resource types to resolve cross-resource references.
   * For example: after syncing entities, then nodes, then services - call this to
   * resolve entity→node, node→service, and other cross-resource relationships.
   *
   * POST /integrations/manual-sync/retry-relationships
   */
  @Post('retry-relationships')
  retryPendingRelationships(
    @TenantId() tenantId: string,
    @ZodBody(RetryRelationshipsBodySchema) body: RetryRelationshipsBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_RETRY_RELATIONSHIPS,
      {
        tenantId,
        provider: body.provider,
      },
    );
  }

  /**
   * Force rebuild relationships for ALL synced resources (regardless of syncStage)
   *
   * Unlike retry-relationships which only processes resources with pending status,
   * this endpoint processes ALL resources that have been synced.
   *
   * Use when relationships are missing but resources show as 'complete'.
   *
   * POST /integrations/manual-sync/force-rebuild-relationships
   *
   * Body:
   * - provider: string (optional, default: 'shopify')
   * - resourceType: string (optional) - Filter by resource type
   * - clearFirst: boolean (optional) - Clear reference fields before setting (useful for reordering)
   */
  @Post('force-rebuild-relationships')
  forceRebuildRelationships(
    @TenantId() tenantId: string,
    @ZodBody(ForceRebuildRelationshipsBodySchema)
    body: ForceRebuildRelationshipsBody,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_SYNC_FORCE_REBUILD_RELATIONSHIPS,
      {
        tenantId,
        provider: body.provider,
        resourceType: body.resourceType,
        clearFirst: body.clearFirst,
      },
    );
  }
}
