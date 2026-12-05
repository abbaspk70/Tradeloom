import { Injectable, Logger } from '@nestjs/common';
import {
  DEPENDENT_SYNC_DELAY_MS,
  entitySnapshotSelect,
  EventBusService,
  locationSnapshotSelect,
  nodeSnapshotSelect,
  PAGE_SHOWN_FIELDS,
  PrismaService,
  serviceSnapshotSelect,
  toEntitySnapshot,
  toLocationSnapshot,
  toNodeSnapshot,
  toServiceSnapshot,
} from '@app/shared';
import type { LookupChangedEvent, ResourceType, SyncEvent } from '@app/shared';
import {
  changedColumns,
  ENTITY_RULES,
  LOCATION_RULES,
  NODE_RULES,
  SERVICE_RULES,
  staleDependents,
} from './dependent-sync.rules';
import type { DependencyRule, MappedSet } from './dependent-sync.rules';
import { LOOKUP_RULES } from './lookup.rules';

type Dependents = Record<ResourceType, Set<string>>;

/**
 * Re-syncs the resources whose sync data copies a changed one, e.g. a device's
 * service-node page after a repair is added. Runs after a resource's own sync;
 * bulk and dependent jobs do not call it (bulk sync already covers everything,
 * and a dependent re-sync must not fan out again).
 */
@Injectable()
export class DependentSyncService {
  private readonly logger = new Logger(DependentSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  async scheduleDependents(event: SyncEvent): Promise<void> {
    const mappingSets = await this.mappedSets(event.tenantId);
    if (mappingSets.length === 0) return;

    const dependents: Dependents = {
      entity: new Set(),
      node: new Set(),
      service: new Set(),
      location: new Set(),
      trade_in: new Set(),
    };
    switch (event.resourceType) {
      case 'entity':
        await this.collect(
          ENTITY_RULES,
          event,
          event.previous,
          mappingSets,
          dependents,
          () =>
            this.prisma.entity
              .findFirst({
                where: { tenantId: event.tenantId, id: event.resourceId },
                select: entitySnapshotSelect,
              })
              .then((row) => row && toEntitySnapshot(row)),
        );
        break;
      case 'node':
        await this.collect(
          NODE_RULES,
          event,
          event.previous,
          mappingSets,
          dependents,
          () =>
            this.prisma.node
              .findFirst({
                where: { tenantId: event.tenantId, id: event.resourceId },
                select: nodeSnapshotSelect,
              })
              .then((row) => row && toNodeSnapshot(row)),
        );
        break;
      case 'service':
        await this.collect(
          SERVICE_RULES,
          event,
          event.previous,
          mappingSets,
          dependents,
          () =>
            this.prisma.service
              .findFirst({
                where: { tenantId: event.tenantId, id: event.resourceId },
                select: serviceSnapshotSelect,
              })
              .then((row) => row && toServiceSnapshot(row)),
        );
        break;
      case 'location':
        await this.collect(
          LOCATION_RULES,
          event,
          event.previous,
          mappingSets,
          dependents,
          () =>
            this.prisma.shopLocation
              .findFirst({
                where: { tenantId: event.tenantId, id: event.resourceId },
                select: locationSnapshotSelect,
              })
              .then((row) => row && toLocationSnapshot(row)),
        );
        break;
      // Nothing copies a trade-in entry
      case 'trade_in':
        break;
    }
    // The resource's own sync just ran
    dependents[event.resourceType].delete(event.resourceId);

    await this.publish(
      event.tenantId,
      dependents,
      `${event.resourceType}:${event.resourceId}`,
      {
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        action: event.action,
      },
    );
  }

  /**
   * A lookup (template, variant, node group or type, entity type) changed columns
   * that synced records copy: re-sync the records whose mapped fields show them.
   */
  async scheduleLookupDependents(event: LookupChangedEvent): Promise<void> {
    const mappingSets = await this.mappedSets(event.tenantId);
    if (mappingSets.length === 0) return;

    const dependents: Dependents = {
      entity: new Set(),
      node: new Set(),
      service: new Set(),
      location: new Set(),
      trade_in: new Set(),
    };
    const change = {
      action: 'updated' as const,
      changed: new Set(event.changedColumns),
    };
    // Typed by each lookup's columns where they are written; any column name here
    const rules = LOOKUP_RULES[event.lookupType] as unknown as DependencyRule<
      Record<string, unknown>
    >[];
    for (const rule of rules) {
      const stale = staleDependents(rule, change, mappingSets);
      if (!stale) continue;
      const found = await rule.find({
        prisma: this.prisma,
        tenantId: event.tenantId,
        resourceId: event.lookupId,
        owners: [],
        nodeTypeKeys: stale.nodeTypeKeys,
      });
      found.forEach((id) => dependents[rule.dependent].add(id));
    }

    await this.publish(
      event.tenantId,
      dependents,
      `${event.lookupType}:${event.lookupId}`,
      {
        lookupType: event.lookupType,
        lookupId: event.lookupId,
        changedColumns: event.changedColumns.join(','),
      },
    );
  }

  // One debounced re-sync per dependent, logged as one event
  private async publish(
    tenantId: string,
    dependents: Dependents,
    dependentOf: string,
    cause: Record<string, string>,
  ): Promise<void> {
    const counts = {
      entities: dependents.entity.size,
      nodes: dependents.node.size,
      services: dependents.service.size,
      locations: dependents.location.size,
      tradeIns: dependents.trade_in.size,
    };
    if (Object.values(counts).every((count) => count === 0)) return;

    await Promise.all(
      (Object.keys(dependents) as ResourceType[]).flatMap((resourceType) =>
        [...dependents[resourceType]].map((resourceId) =>
          this.eventBus.publishDependentSync(
            this.dependentEvent(
              tenantId,
              resourceType,
              resourceId,
              dependentOf,
            ),
            DEPENDENT_SYNC_DELAY_MS,
          ),
        ),
      ),
    );
    this.logger.log({
      event: 'dependents_scheduled',
      tenantId,
      ...cause,
      ...counts,
    });
  }

  private async collect<S extends object>(
    rules: DependencyRule<S>[],
    event: SyncEvent,
    previous: S | undefined,
    mappingSets: MappedSet[],
    dependents: Dependents,
    loadCurrent: () => Promise<S | null>,
  ): Promise<void> {
    const current = event.action === 'deleted' ? null : await loadCurrent();
    const change = {
      action: event.action,
      changed: changedColumns(previous, current),
    };
    const owners = [current, previous].filter((owner): owner is S => !!owner);

    for (const rule of rules) {
      const stale = staleDependents(rule, change, mappingSets);
      if (!stale) continue;
      const ids = await rule.find({
        prisma: this.prisma,
        tenantId: event.tenantId,
        resourceId: event.resourceId,
        owners,
        nodeTypeKeys: stale.nodeTypeKeys,
      });
      ids.forEach((id) => dependents[rule.dependent].add(id));
    }
  }

  // The source fields each active mapping set sends, from any provider
  private async mappedSets(tenantId: string): Promise<MappedSet[]> {
    const sets = await this.prisma.mappingSet.findMany({
      where: { tenantId, isActive: true },
      select: {
        resourceType: true,
        targetType: true,
        nodeTypeFilter: true,
        fieldMappings: {
          where: { enabled: true },
          select: { internalField: true },
        },
      },
    });
    return sets.map((set) => ({
      resourceType: set.resourceType,
      nodeTypeFilter: set.nodeTypeFilter,
      fields: [
        ...set.fieldMappings.map((mapping) => mapping.internalField),
        // A metaobject's status follows these when its type is publishable
        ...(set.targetType === 'metaobject' ? PAGE_SHOWN_FIELDS : []),
      ],
    }));
  }

  // Data is loaded when the job runs, so a job replaced in the debounce syncs the latest
  private dependentEvent(
    tenantId: string,
    resourceType: ResourceType,
    resourceId: string,
    dependentOf: string,
  ): SyncEvent {
    const base = {
      tenantId,
      resourceId,
      action: 'updated' as const,
      timestamp: new Date(),
      data: null,
      metadata: { dependentOf },
    };
    switch (resourceType) {
      case 'entity':
        return { ...base, resourceType };
      case 'node':
        return { ...base, resourceType };
      case 'service':
        return { ...base, resourceType };
      case 'location':
        return { ...base, resourceType };
      case 'trade_in':
        return { ...base, resourceType };
    }
  }
}
