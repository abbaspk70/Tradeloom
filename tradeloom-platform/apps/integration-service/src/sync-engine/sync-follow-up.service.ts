import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  SyncEvent,
  EventBusService,
  DEPENDENT_SYNC_DELAY_MS,
  serviceSnapshotSelect,
  toServiceSnapshot,
} from '@app/shared';
import { PrismaService } from '@app/shared';
import { SourceDataService } from '../source-data/source-data.service';
import { DependentSyncService } from '../dependent-sync/dependent-sync.service';
import type { Provider } from '@app/shared';

/**
 * What follows a sync job in the processor: loading current data for retry and
 * dependent jobs, counting a resource's provider objects, queuing retries after a
 * transient provider error, and scheduling the re-syncs a change makes due
 * (dependents, and the resource itself when a new object appeared next to another).
 */
@Injectable()
export class SyncFollowUpService {
  private readonly logger = new Logger(SyncFollowUpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
    private readonly sourceData: SourceDataService,
    private readonly dependentSync: DependentSyncService,
  ) {}

  async scheduleRetries(
    event: SyncEvent,
    providers: Provider[],
  ): Promise<void> {
    for (const provider of providers) {
      const base = {
        tenantId: event.tenantId,
        resourceId: event.resourceId,
        action: 'updated' as const,
        timestamp: new Date(),
        data: null,
        metadata: { retryFailed: true, provider },
      };
      await this.eventBus.publishRetrySync(
        event.resourceType === 'entity'
          ? { ...base, resourceType: 'entity' }
          : event.resourceType === 'node'
            ? { ...base, resourceType: 'node' }
            : event.resourceType === 'location'
              ? { ...base, resourceType: 'location' }
              : event.resourceType === 'trade_in'
                ? { ...base, resourceType: 'trade_in' }
                : { ...base, resourceType: 'service' },
      );
      this.logger.log({
        event: 'sync_retry_scheduled',
        tenantId: event.tenantId,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        provider,
      });
    }
  }

  // How many of the resource's targets have an object in a provider
  providerObjects(event: SyncEvent): Promise<number> {
    return this.prisma.syncResource.count({
      where: {
        tenantId: event.tenantId,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        externalId: { not: null },
      },
    });
  }

  /**
   * Creates, updates, dependent re-syncs and retries are queued without data, so the
   * job syncs what the resource looks like when it runs. Null when the resource was
   * deleted in the meantime. A trade-in entry exists only while its device has a
   * base price, so its job becomes a delete then: the entry synced before goes.
   */
  async withCurrentData(event: SyncEvent): Promise<SyncEvent | null> {
    try {
      const data = await this.sourceData.load(
        event.tenantId,
        event.resourceType,
        event.resourceId,
      );
      return { ...event, data } as SyncEvent;
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      if (event.resourceType === 'trade_in') {
        return { ...event, action: 'deleted', data: null };
      }
      this.logger.debug(
        `${event.resourceType} ${event.resourceId} no longer exists, skipping`,
      );
      return null;
    }
  }

  /**
   * A service's campaign starting or ending: its data now, and `previous` as it was
   * just before the moment, so the price change re-syncs the lists showing it.
   * Null when the service was deleted in the meantime.
   */
  async withCampaignSwitch(
    event: SyncEvent,
    campaignAt: string,
  ): Promise<SyncEvent | null> {
    const current = await this.withCurrentData(event);
    if (!current) return null;
    const row = await this.prisma.service.findFirst({
      where: { tenantId: event.tenantId, id: event.resourceId },
      select: serviceSnapshotSelect,
    });
    if (!row) return null;
    const justBefore = new Date(Date.parse(campaignAt) - 1);
    return {
      ...current,
      previous: toServiceSnapshot(row, justBefore),
    } as SyncEvent;
  }

  /**
   * After a non-bulk, non-dependent job: re-sync what the change makes stale.
   * `objectsBefore` is the resource's provider object count before the job.
   */
  async afterSync(
    event: SyncEvent,
    objectsBefore: number,
    retryFailed: boolean | undefined,
  ): Promise<void> {
    if (event.action === 'deleted') {
      await this.dependentSync.scheduleDependents(event);
      return;
    }
    const objectsAfter = await this.providerObjects(event);
    // A resource's targets reference each other (a category page links its own
    // collection, the collection its page). One written before the other existed
    // left that link out, so a new object next to another one means syncing again
    if (objectsAfter > objectsBefore && objectsAfter > 1) {
      await this.eventBus.publishDependentSync(
        {
          ...event,
          action: 'updated',
          data: null,
          previous: undefined,
          metadata: {
            dependentOf: `${event.resourceType}:${event.resourceId}`,
          },
        },
        DEPENDENT_SYNC_DELAY_MS,
      );
    }
    // Lists that reference this resource left it out while it had no provider
    // object (a create Shopify rejected), so its first one counts as a create
    const appeared = objectsBefore === 0 && objectsAfter > 0;
    // A retry repeats a change whose dependents were already scheduled
    if (retryFailed && !appeared) return;
    await this.dependentSync.scheduleDependents(
      appeared ? { ...event, action: 'created' } : event,
    );
  }
}
