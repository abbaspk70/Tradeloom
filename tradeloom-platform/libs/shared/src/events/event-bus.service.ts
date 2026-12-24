import { withCorrelationId } from '../correlation/correlation-context';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { getErrorMessage } from '../utils/error-message';
import {
  SYNC_QUEUES,
  COLLECTION_RULE_JOB_OPTIONS,
  COLLECTION_RULE_QUEUE,
  CHAT_INDEX_DELAY_MS,
  CHAT_INDEX_QUEUE,
  DEFAULT_JOB_OPTIONS,
  DEPENDENT_SYNC_DELAY_MS,
  LOOKUP_QUEUE,
  LOOKUP_SYNCED_COLUMNS,
  REDIS_CONFIG,
  SYNC_RETRY_JOB_OPTIONS,
} from './events.constants';
import type {
  EntitySnapshot,
  NodeSnapshot,
  ServiceSnapshot,
} from './sync-snapshots';
import {
  CollectionRuleRequest,
  EntitySyncEvent,
  LookupChangedEvent,
  LookupType,
  ServiceSyncEvent,
  NodeSyncEvent,
  LocationSyncEvent,
  TradeInSyncEvent,
  SyncEvent,
  SyncJobName,
  ChatIndexJob,
  ChatIndexTarget,
} from './events.types';

// What a delete's database rules removed or changed, read before the delete ran
export interface CascadeEffects {
  entities?: { id: string; previous: EntitySnapshot }[];
  nodes?: { id: string; previous: NodeSnapshot }[];
  services?: { id: string; previous: ServiceSnapshot }[];
  // Kept but changed (a SetNull): re-synced, not deleted
  changedNodeIds?: string[];
}

/**
 * EventBusService
 *
 * Centralized service for publishing sync events to BullMQ queues.
 * Used by entity-service, service-service, and node-service to emit events.
 */
@Injectable()
export class EventBusService implements OnModuleDestroy {
  private readonly logger = new Logger(EventBusService.name);

  private entityQueue: Queue;
  private serviceQueue: Queue;
  private nodeQueue: Queue;
  private locationQueue: Queue;
  private tradeInQueue: Queue;
  private lookupQueue: Queue;
  private collectionRuleQueue: Queue;
  private chatIndexQueue: Queue;

  constructor() {
    const connection = {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    };

    this.entityQueue = new Queue(SYNC_QUEUES.ENTITY, { connection });
    this.serviceQueue = new Queue(SYNC_QUEUES.SERVICE, { connection });
    this.nodeQueue = new Queue(SYNC_QUEUES.NODE, { connection });
    this.locationQueue = new Queue(SYNC_QUEUES.LOCATION, { connection });
    this.tradeInQueue = new Queue(SYNC_QUEUES.TRADE_IN, { connection });
    this.lookupQueue = new Queue(LOOKUP_QUEUE, { connection });
    this.collectionRuleQueue = new Queue(COLLECTION_RULE_QUEUE, { connection });
    this.chatIndexQueue = new Queue(CHAT_INDEX_QUEUE, { connection });

    this.logger.log('EventBusService initialized with Redis queues');
  }

  async onModuleDestroy() {
    await Promise.all([
      this.entityQueue.close(),
      this.serviceQueue.close(),
      this.nodeQueue.close(),
      this.locationQueue.close(),
      this.tradeInQueue.close(),
      this.lookupQueue.close(),
      this.collectionRuleQueue.close(),
      this.chatIndexQueue.close(),
    ]);
    this.logger.log('EventBusService queues closed');
  }

  /**
   * Publish an entity sync event
   */
  async publishEntityEvent(event: EntitySyncEvent): Promise<void> {
    const jobName: SyncJobName = `entity.${event.action}`;
    try {
      await this.entityQueue.add(jobName, withCorrelationId(event), {
        ...DEFAULT_JOB_OPTIONS,
        jobId: `${event.tenantId}-entity-${event.resourceId}-${event.action}-${Date.now()}`,
      });
      this.logger.debug(
        `Published entity event: ${jobName} for ${event.resourceId}`,
      );
      await this.noteForChat(event.tenantId, 'entity', event.resourceId);
    } catch (error) {
      this.logger.error(
        `Failed to publish entity event: ${getErrorMessage(error)}`,
      );
      throw error;
    }
  }

  /**
   * Publish a service sync event
   */
  async publishServiceEvent(event: ServiceSyncEvent): Promise<void> {
    const jobName: SyncJobName = `service.${event.action}`;
    try {
      await this.serviceQueue.add(jobName, withCorrelationId(event), {
        ...DEFAULT_JOB_OPTIONS,
        jobId: `${event.tenantId}-service-${event.resourceId}-${event.action}-${Date.now()}`,
      });
      this.logger.debug(
        `Published service event: ${jobName} for ${event.resourceId}`,
      );
      await this.noteForChat(event.tenantId, 'service', event.resourceId);
    } catch (error) {
      this.logger.error(
        `Failed to publish service event: ${getErrorMessage(error)}`,
      );
      throw error;
    }
  }

  /**
   * Publish a node sync event
   */
  async publishNodeEvent(event: NodeSyncEvent): Promise<void> {
    const jobName: SyncJobName = `node.${event.action}`;
    try {
      await this.nodeQueue.add(jobName, withCorrelationId(event), {
        ...DEFAULT_JOB_OPTIONS,
        jobId: `${event.tenantId}-node-${event.resourceId}-${event.action}-${Date.now()}`,
      });
      this.logger.debug(
        `Published node event: ${jobName} for ${event.resourceId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to publish node event: ${getErrorMessage(error)}`,
      );
      throw error;
    }
  }

  /**
   * Publish a location sync event (tenant-service, after the write)
   */
  async publishLocationEvent(event: LocationSyncEvent): Promise<void> {
    const jobName: SyncJobName = `location.${event.action}`;
    try {
      await this.locationQueue.add(jobName, withCorrelationId(event), {
        ...DEFAULT_JOB_OPTIONS,
        jobId: `${event.tenantId}-location-${event.resourceId}-${event.action}-${Date.now()}`,
      });
      this.logger.debug(
        `Published location event: ${jobName} for ${event.resourceId}`,
      );
      await this.noteForChat(event.tenantId, 'location', event.resourceId);
    } catch (error) {
      this.logger.error(
        `Failed to publish location event: ${getErrorMessage(error)}`,
      );
      throw error;
    }
  }

  /**
   * Publish a trade-in sync event (bulk and manual sync in integration-service)
   */
  async publishTradeInEvent(event: TradeInSyncEvent): Promise<void> {
    const jobName: SyncJobName = `trade_in.${event.action}`;
    await this.tradeInQueue.add(jobName, withCorrelationId(event), {
      ...DEFAULT_JOB_OPTIONS,
      jobId: `${event.tenantId}-trade_in-${event.resourceId}-${event.action}-${Date.now()}`,
    });
    await this.noteForChat(event.tenantId, 'trade_in', event.resourceId);
  }

  /**
   * After a change to what devices' trade-in entries show (base prices, questions,
   * answers, the rounding step, trade-in attributes): re-sync those devices' entries
   * (entity ids). Debounced like dependent re-syncs, so an import or a series of
   * edits syncs each entry once; the job loads the data when it runs, and a device
   * left without prices loses its entry. `cause` names the change, e.g.
   * `trade_in_question:<id>`. The change is saved, so a failed publish is logged.
   */
  async resyncTradeIns(
    tenantId: string,
    entityIds: string[],
    cause: string,
  ): Promise<void> {
    const results = await Promise.allSettled(
      [...new Set(entityIds)].map((resourceId) => {
        const event: TradeInSyncEvent = {
          tenantId,
          resourceType: 'trade_in',
          resourceId,
          action: 'updated',
          timestamp: new Date(),
          data: null,
          metadata: { dependentOf: cause },
        };
        return this.publishDependentSync(event, DEPENDENT_SYNC_DELAY_MS);
      }),
    );
    const failed = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failed.length > 0) {
      this.logger.error(
        `Could not queue ${failed.length} of ${results.length} trade-in re-syncs after ${cause}: ${getErrorMessage(failed[0].reason)}`,
      );
    }
  }

  /**
   * Debounced re-sync of a resource whose sync data copies another resource (a
   * device's service node lists its repairs). Each publish within `delayMs` replaces
   * the waiting job and restarts the delay, so a burst of changes, such as an
   * import, syncs the dependent once, after the burst settles.
   */
  async publishDependentSync(event: SyncEvent, delayMs: number): Promise<void> {
    const jobName: SyncJobName = `${event.resourceType}.${event.action}`;
    await this.queueFor(event).add(jobName, withCorrelationId(event), {
      ...DEFAULT_JOB_OPTIONS,
      delay: delayMs,
      deduplication: {
        id: `dependent-${event.tenantId}-${event.resourceType}-${event.resourceId}`,
        ttl: delayMs,
        extend: true,
        replace: true,
      },
    });
    if (event.resourceType !== 'node') {
      await this.noteForChat(
        event.tenantId,
        event.resourceType,
        event.resourceId,
      );
    }
  }

  /**
   * Re-sync a service when its campaign starts or ends, so its price switches on
   * time without an edit. One job per service and moment (saving twice queues it
   * once); a moment that is no longer the campaign's still re-syncs, harmlessly.
   */
  async scheduleCampaignSync(
    tenantId: string,
    serviceId: string,
    at: Date,
  ): Promise<void> {
    const delay = at.getTime() - Date.now();
    if (delay <= 0) return;
    const event: SyncEvent = {
      tenantId,
      resourceType: 'service',
      resourceId: serviceId,
      action: 'updated',
      timestamp: new Date(),
      data: null,
      metadata: { campaignAt: at.toISOString() },
    };
    try {
      await this.queueFor(event).add(
        'service.updated',
        withCorrelationId(event),
        {
          ...DEFAULT_JOB_OPTIONS,
          delay,
          jobId: `campaign-${tenantId}-${serviceId}-${at.getTime()}`,
        },
      );
    } catch (error) {
      this.logger.error(
        `Failed to schedule the campaign re-sync of service ${serviceId} at ${at.toISOString()}: ${getErrorMessage(error)}`,
      );
    }
  }

  /**
   * After a lookup (template, variant, node group or type, entity type) was updated:
   * if a column synced records copy changed, tell integration-service, which
   * re-syncs those records. Best effort like the other emitters: the edit is
   * already saved, so a failed publish is logged, not thrown.
   */
  async publishLookupChange(
    tenantId: string,
    lookupType: LookupType,
    before: { id: string } & Record<string, unknown>,
    after: Record<string, unknown>,
  ): Promise<void> {
    const changedColumns = LOOKUP_SYNCED_COLUMNS[lookupType].filter(
      (column) =>
        JSON.stringify(before[column]) !== JSON.stringify(after[column]),
    );
    if (changedColumns.length === 0) return;
    const event: LookupChangedEvent = {
      tenantId,
      lookupType,
      lookupId: before.id,
      changedColumns,
      timestamp: new Date(),
    };
    try {
      await this.lookupQueue.add(
        `${lookupType}.updated`,
        withCorrelationId(event),
        DEFAULT_JOB_OPTIONS,
      );
      // The shop's chat copies service types' names and details and the business
      if (lookupType === 'serviceTemplate') {
        await this.noteForChat(tenantId, 'service_template', before.id);
      } else if (lookupType === 'businessProfile') {
        await this.noteForChat(tenantId, 'business');
      }
    } catch (error) {
      this.logger.error(
        `Failed to publish ${lookupType} ${before.id} change: ${getErrorMessage(error)}`,
      );
    }
  }

  /**
   * After a delete commits, announce what its database rules took with it, read
   * before the delete ran: a `deleted` event (with the record as it was) for every
   * record removed, and a debounced re-sync for every record changed but kept (a
   * SetNull). `cause` names the delete, e.g. `entity:<id>`. The delete already
   * happened, so a failed publish is logged and counted, not thrown.
   */
  async announceCascade(
    tenantId: string,
    cause: string,
    effects: CascadeEffects,
  ): Promise<void> {
    const base = {
      tenantId,
      action: 'deleted' as const,
      timestamp: new Date(),
      data: null,
    };
    const publishes = [
      ...(effects.entities ?? []).map(({ id, previous }) =>
        this.publishEntityEvent({
          ...base,
          resourceType: 'entity',
          resourceId: id,
          previous,
        }),
      ),
      ...(effects.nodes ?? []).map(({ id, previous }) =>
        this.publishNodeEvent({
          ...base,
          resourceType: 'node',
          resourceId: id,
          previous,
        }),
      ),
      ...(effects.services ?? []).map(({ id, previous }) =>
        this.publishServiceEvent({
          ...base,
          resourceType: 'service',
          resourceId: id,
          previous,
        }),
      ),
      ...(effects.changedNodeIds ?? []).map((id) =>
        this.publishDependentSync(
          {
            tenantId,
            resourceType: 'node',
            resourceId: id,
            action: 'updated',
            timestamp: new Date(),
            data: null,
            metadata: { dependentOf: cause },
          },
          DEPENDENT_SYNC_DELAY_MS,
        ),
      ),
    ];
    const results = await Promise.allSettled(publishes);
    const failed = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    this.logger.log({
      event: 'cascade_announced',
      tenantId,
      cause,
      removedEntities: effects.entities?.length ?? 0,
      removedNodes: effects.nodes?.length ?? 0,
      removedServices: effects.services?.length ?? 0,
      changedNodes: effects.changedNodeIds?.length ?? 0,
      failed: failed.length,
    });
    if (failed.length > 0) {
      this.logger.error(
        `Could not announce ${failed.length} of ${results.length} cascade effects of ${cause}: ${getErrorMessage(failed[0].reason)}`,
      );
    }
  }

  /**
   * Retry of a resource's targets that failed with a transient provider error
   * (`metadata.retryFailed`). One per resource and provider: while one is queued,
   * later failures join it, since it retries whatever is failed when it runs.
   */
  async publishRetrySync(event: SyncEvent): Promise<void> {
    const jobName: SyncJobName = `${event.resourceType}.${event.action}`;
    await this.queueFor(event).add(jobName, withCorrelationId(event), {
      ...SYNC_RETRY_JOB_OPTIONS,
      deduplication: {
        id: `retry-${event.tenantId}-${event.resourceType}-${event.resourceId}-${event.metadata?.provider}`,
      },
    });
  }

  /**
   * Queue an approved draft's collection rule for integration-service (one job per
   * draft). Throws when it cannot be queued: the approval records the draft as failed.
   */
  async requestCollectionRule(request: CollectionRuleRequest): Promise<void> {
    await this.collectionRuleQueue.add(
      'collection_rule.set',
      withCorrelationId(request),
      {
        ...COLLECTION_RULE_JOB_OPTIONS,
        jobId: `collection-rule-${request.draftId}`,
      },
    );
  }

  /**
   * Tells chat-service a record its knowledge copy shows may have changed (see
   * CHAT_INDEX_QUEUE). Notes for the same record within CHAT_INDEX_DELAY_MS share a job
   * id and collapse; chat-service reads the record when the job runs and skips shops
   * without the chat feature. The change is already saved and the copy can be
   * rebuilt, so a failed note is logged, never thrown into the domain write.
   */
  async noteForChat(
    tenantId: string,
    target: ChatIndexTarget,
    resourceId?: string,
  ): Promise<void> {
    const job: ChatIndexJob = { tenantId, target, resourceId };
    const window = Math.floor(Date.now() / CHAT_INDEX_DELAY_MS);
    try {
      await this.chatIndexQueue.add(`chat.${target}`, withCorrelationId(job), {
        ...DEFAULT_JOB_OPTIONS,
        removeOnComplete: true,
        delay: CHAT_INDEX_DELAY_MS,
        jobId: `${tenantId}-${target}-${resourceId ?? 'shop'}-${window}`,
      });
    } catch (error) {
      this.logger.error({
        event: 'chat_note_failed',
        tenantId,
        target,
        resourceId,
        error: getErrorMessage(error),
      });
    }
  }

  private queueFor(event: SyncEvent): Queue {
    return {
      entity: this.entityQueue,
      service: this.serviceQueue,
      node: this.nodeQueue,
      location: this.locationQueue,
      trade_in: this.tradeInQueue,
    }[event.resourceType];
  }

  /**
   * Get queue health status
   */
  async getQueueStats() {
    const [entityStats, serviceStats, nodeStats] = await Promise.all([
      this.getQueueInfo(this.entityQueue),
      this.getQueueInfo(this.serviceQueue),
      this.getQueueInfo(this.nodeQueue),
    ]);

    return {
      entity: entityStats,
      service: serviceStats,
      node: nodeStats,
    };
  }

  private async getQueueInfo(queue: Queue) {
    const [waiting, active, completed, failed] = await Promise.all([
      queue.getWaitingCount(),
      queue.getActiveCount(),
      queue.getCompletedCount(),
      queue.getFailedCount(),
    ]);

    return { waiting, active, completed, failed };
  }
}
