import { Controller, Post, Param, UseGuards, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  BulkUnsyncSchema,
  ClearSyncRecordsByTypeSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UnsyncQuerySchema,
  sendMessage,
} from '@app/shared';
import type {
  BulkUnsyncDto,
  ClearSyncRecordsByTypeDto,
  UnsyncQuery,
} from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

/**
 * Manual Unsync Controller
 *
 * API endpoints for removing resources from external systems (e.g., Shopify)
 * without deleting them from the internal database.
 *
 * Use cases:
 * - Remove a product from Shopify but keep it in your system
 * - Clean up sync records for resources that were deleted externally
 * - Reset sync state before re-syncing with different mapping
 */
// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/manual-unsync')
@UseGuards(JwtAuthGuard, TenantGuard)
export class ManualUnsyncController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  /**
   * Unsync a single entity from external systems
   * POST /integrations/manual-unsync/entity/:id
   *
   * Query params:
   * - deleteFromProvider: boolean (default: true) - Also delete from external system
   * - connectionId: string (optional) - Unsync from specific connection only
   */
  @Post('entity/:id')
  unsyncEntity(
    @TenantId() tenantId: string,
    @Param('id') entityId: string,
    @ZodQuery(UnsyncQuerySchema) query: UnsyncQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_UNSYNC_ENTITY,
      {
        tenantId,
        entityId,
        ...query,
      },
    );
  }

  /**
   * Unsync a single node from external systems
   * POST /integrations/manual-unsync/node/:id
   *
   * Query params:
   * - deleteFromProvider: boolean (default: true) - Also delete from external system
   * - connectionId: string (optional) - Unsync from specific connection only
   */
  @Post('node/:id')
  unsyncNode(
    @TenantId() tenantId: string,
    @Param('id') nodeId: string,
    @ZodQuery(UnsyncQuerySchema) query: UnsyncQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_UNSYNC_NODE,
      {
        tenantId,
        nodeId,
        ...query,
      },
    );
  }

  /**
   * Unsync a single service from external systems
   * POST /integrations/manual-unsync/service/:id
   *
   * Query params:
   * - deleteFromProvider: boolean (default: true) - Also delete from external system
   * - connectionId: string (optional) - Unsync from specific connection only
   */
  @Post('service/:id')
  unsyncService(
    @TenantId() tenantId: string,
    @Param('id') serviceId: string,
    @ZodQuery(UnsyncQuerySchema) query: UnsyncQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_UNSYNC_SERVICE,
      {
        tenantId,
        serviceId,
        ...query,
      },
    );
  }

  /**
   * Bulk unsync multiple resources
   * POST /integrations/manual-unsync/bulk
   *
   * Body:
   * - resourceType: 'entity' | 'node' | 'service'
   * - resourceIds: string[] - Array of resource IDs to unsync
   * - deleteFromProvider: boolean (default: true) - Also delete from external system
   * - connectionId: string (optional) - Unsync from specific connection only
   */
  @Post('bulk')
  unsyncBulk(
    @TenantId() tenantId: string,
    @ZodBody(BulkUnsyncSchema)
    body: BulkUnsyncDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_UNSYNC_BULK,
      {
        tenantId,
        resourceType: body.resourceType,
        resourceIds: body.resourceIds,
        deleteFromProvider: body.deleteFromProvider !== false, // Default to true
        connectionId: body.connectionId,
      },
    );
  }

  /**
   * Clear all sync records for a resource type WITHOUT deleting from external systems
   * POST /integrations/manual-unsync/clear-by-type
   *
   * Use this when you want to reset sync state while keeping data in Shopify.
   * After clearing, resources can be re-synced fresh.
   *
   * Body:
   * - resourceType: 'entity' | 'node' | 'service' - Type to clear
   * - provider: string (optional) - Filter by provider (e.g., 'shopify')
   */
  @Post('clear-by-type')
  clearSyncRecordsByType(
    @TenantId() tenantId: string,
    @ZodBody(ClearSyncRecordsByTypeSchema)
    body: ClearSyncRecordsByTypeDto,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.MANUAL_UNSYNC_CLEAR_BY_TYPE,
      {
        tenantId,
        resourceType: body.resourceType,
        provider: body.provider,
      },
    );
  }
}
