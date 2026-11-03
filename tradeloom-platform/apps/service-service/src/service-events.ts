import { Injectable, Logger } from '@nestjs/common';
import { Service } from '@prisma/client';
import { campaignMoments, EventBusService, PrismaService } from '@app/shared';
import type { ServiceSnapshot } from '@app/shared';

// What publishing reads from a service: its id and its campaign moments
type PublishedService = Pick<
  Service,
  'id' | 'campaignPrice' | 'campaignStartsAt' | 'campaignEndsAt'
>;

/**
 * Publishes service sync events after a write commits. Events carry no data:
 * integration-service loads it when the job runs (SourceDataService, the one
 * builder), so they only say what changed and carry the snapshot before it.
 */
@Injectable()
export class ServiceEvents {
  private readonly logger = new Logger(ServiceEvents.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  /** Events for many services written at once (imports, renames, bulk edits). */
  async publishBulk(
    tenantId: string,
    createdServiceIds: string[],
    updatedServices: Map<string, ServiceSnapshot>,
  ): Promise<void> {
    const allServiceIds = [...createdServiceIds, ...updatedServices.keys()];

    if (allServiceIds.length === 0) return;

    const services = await this.prisma.service.findMany({
      where: { tenantId, id: { in: allServiceIds } },
      select: {
        id: true,
        campaignPrice: true,
        campaignStartsAt: true,
        campaignEndsAt: true,
      },
    });

    const createdServiceIdSet = new Set(createdServiceIds);

    for (const service of services) {
      const action = createdServiceIdSet.has(service.id)
        ? 'created'
        : 'updated';
      await this.publish(
        tenantId,
        service,
        action,
        updatedServices.get(service.id),
      ).catch((err) => {
        this.logger.warn(
          `Failed to emit bulk ${action} event for service ${service.id}`,
          err,
        );
      });
    }
  }

  /** A service's created or updated event, and a re-sync at its campaign moments. */
  async publish(
    tenantId: string,
    service: PublishedService,
    action: 'created' | 'updated',
    // The service before an update, so integration-service can tell what changed
    previous?: ServiceSnapshot,
  ): Promise<void> {
    try {
      await this.eventBus.publishServiceEvent({
        tenantId,
        resourceType: 'service',
        resourceId: service.id,
        action,
        timestamp: new Date(),
        data: null,
        previous,
      });
      // Its price switches when the campaign starts and ends
      for (const at of campaignMoments(service)) {
        await this.eventBus.scheduleCampaignSync(tenantId, service.id, at);
      }
    } catch (error) {
      this.logger.error(
        `Failed to emit service ${action} event for ${service.id}`,
        error,
      );
      // Don't throw - event emission failure shouldn't fail the main operation
    }
  }
}
