import { Injectable, Logger } from '@nestjs/common';
import type { SyncStatus } from '@prisma/client';
import {
  DEPENDENT_SYNC_DELAY_MS,
  EventBusService,
  PrismaService,
} from '@app/shared';
import type { CollectionRuleRequest } from '@app/shared';
import { CollectionRuleOverrideService } from './collection-rule-override.service';

// A collection whose Shopify object is gone or going takes no rule
const GONE: SyncStatus[] = ['deleted', 'unsyncing', 'delete_failed'];

/** Thrown while the page has no collection yet: the job is retried. */
export class CollectionNotReadyError extends Error {}

/**
 * Sets an approved content draft's collection rule (CollectionRuleRequest) as the
 * page's collection rule override, then re-syncs the page so the store gets it. A new
 * page's collection exists only after its first sync: until then the request throws
 * and the queue retries it (COLLECTION_RULE_JOB_OPTIONS).
 */
@Injectable()
export class CollectionRuleRequestService {
  private readonly logger = new Logger(CollectionRuleRequestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly overrides: CollectionRuleOverrideService,
    private readonly eventBus: EventBusService,
  ) {}

  async apply(request: CollectionRuleRequest): Promise<void> {
    const { tenantId, nodeId, provider } = request;
    const collection = await this.prisma.syncResource.findFirst({
      where: {
        tenantId,
        provider,
        resourceType: 'node',
        resourceId: nodeId,
        targetType: 'collection',
        externalId: { not: null },
        syncStatus: { notIn: GONE },
      },
      select: { id: true },
    });
    if (!collection) {
      const page = await this.prisma.node.findFirst({
        where: { id: nodeId, tenantId },
        select: { id: true },
      });
      if (!page) {
        // Deleted since approval: nothing to set, nothing to retry
        this.logger.warn({
          event: 'collection_rule_page_gone',
          tenantId,
          nodeId,
          draftId: request.draftId,
        });
        return;
      }
      throw new CollectionNotReadyError(
        `Page ${nodeId} has no ${provider} collection yet`,
      );
    }

    const rule = {
      matchPolicy: request.matchPolicy,
      rules: request.rules,
      isActive: true,
    };
    const existing = await this.prisma.collectionRuleOverride.findFirst({
      where: { tenantId, provider, syncResourceId: collection.id },
      select: { id: true },
    });
    if (existing) {
      await this.overrides.update(tenantId, existing.id, rule);
    } else {
      await this.overrides.create(tenantId, {
        provider,
        syncResourceId: collection.id,
        ...rule,
      });
    }

    // Overrides apply on the next sync
    await this.eventBus.publishDependentSync(
      {
        tenantId,
        resourceType: 'node',
        resourceId: nodeId,
        action: 'updated',
        timestamp: new Date(),
        data: null,
        metadata: { dependentOf: `collection_rule:${request.draftId}` },
      },
      DEPENDENT_SYNC_DELAY_MS,
    );
    this.logger.log({
      event: 'collection_rule_set',
      tenantId,
      nodeId,
      draftId: request.draftId,
      replaced: existing !== null,
    });
  }
}
