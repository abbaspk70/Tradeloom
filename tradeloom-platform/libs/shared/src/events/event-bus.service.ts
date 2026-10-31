import { withCorrelationId } from '../correlation/correlation-context';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { getErrorMessage } from '../utils/error-message';
import {
  SYNC_QUEUES,
  DEFAULT_JOB_OPTIONS,
  REDIS_CONFIG,
  SYNC_RETRY_JOB_OPTIONS,
} from './events.constants';
import {
  EntitySyncEvent,
  ServiceSyncEvent,
  NodeSyncEvent,
  SyncEvent,
  SyncJobName,
} from './events.types';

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

  constructor() {
    const connection = {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    };

    this.entityQueue = new Queue(SYNC_QUEUES.ENTITY, { connection });
    this.serviceQueue = new Queue(SYNC_QUEUES.SERVICE, { connection });
    this.nodeQueue = new Queue(SYNC_QUEUES.NODE, { connection });

    this.logger.log('EventBusService initialized with Redis queues');
  }

  async onModuleDestroy() {
    await Promise.all([
      this.entityQueue.close(),
      this.serviceQueue.close(),
      this.nodeQueue.close(),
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

  private queueFor(event: SyncEvent): Queue {
    return {
      entity: this.entityQueue,
      service: this.serviceQueue,
      node: this.nodeQueue,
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
