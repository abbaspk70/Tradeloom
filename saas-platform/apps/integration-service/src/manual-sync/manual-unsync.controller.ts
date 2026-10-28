import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { ManualUnsyncService } from './manual-unsync.service';

/**
 * Manual Unsync Controller
 *
 * Message pattern handlers for manually removing resources from external systems.
 */
@Controller()
export class ManualUnsyncController {
  constructor(private readonly manualUnsyncService: ManualUnsyncService) {}

  /**
   * Unsync a single entity from external systems
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_UNSYNC_ENTITY)
  async unsyncEntity(
    @Payload()
    data: {
      tenantId: string;
      entityId: string;
      deleteFromProvider?: boolean;
      connectionId?: string;
    },
  ) {
    return this.manualUnsyncService.unsyncEntity(data.tenantId, data.entityId, {
      deleteFromProvider: data.deleteFromProvider,
      connectionId: data.connectionId,
    });
  }

  /**
   * Unsync a single node from external systems
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_UNSYNC_NODE)
  async unsyncNode(
    @Payload()
    data: {
      tenantId: string;
      nodeId: string;
      deleteFromProvider?: boolean;
      connectionId?: string;
    },
  ) {
    return this.manualUnsyncService.unsyncNode(data.tenantId, data.nodeId, {
      deleteFromProvider: data.deleteFromProvider,
      connectionId: data.connectionId,
    });
  }

  /**
   * Unsync a single service from external systems
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_UNSYNC_SERVICE)
  async unsyncService(
    @Payload()
    data: {
      tenantId: string;
      serviceId: string;
      deleteFromProvider?: boolean;
      connectionId?: string;
    },
  ) {
    return this.manualUnsyncService.unsyncService(
      data.tenantId,
      data.serviceId,
      {
        deleteFromProvider: data.deleteFromProvider,
        connectionId: data.connectionId,
      },
    );
  }

  /**
   * Bulk unsync multiple resources
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_UNSYNC_BULK)
  async unsyncBulk(
    @Payload()
    data: {
      tenantId: string;
      resourceType: 'entity' | 'node' | 'service';
      resourceIds: string[];
      deleteFromProvider?: boolean;
      connectionId?: string;
    },
  ) {
    return this.manualUnsyncService.unsyncBulk(
      data.tenantId,
      data.resourceType,
      data.resourceIds,
      {
        deleteFromProvider: data.deleteFromProvider,
        connectionId: data.connectionId,
      },
    );
  }

  /**
   * Clear all sync records for a resource type WITHOUT deleting from external systems
   *
   * Use this when you want to reset sync state while keeping data in Shopify.
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_UNSYNC_CLEAR_BY_TYPE)
  async clearSyncRecordsByType(
    @Payload()
    data: {
      tenantId: string;
      resourceType: 'entity' | 'node' | 'service';
      provider?: string;
    },
  ) {
    return this.manualUnsyncService.clearSyncRecordsByType(
      data.tenantId,
      data.resourceType,
      data.provider,
    );
  }
}
