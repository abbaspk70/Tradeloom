import type { ServiceSnapshot, SyncEvent } from '@app/shared';
import { DEPENDENT_SYNC_DELAY_MS } from '@app/shared';
import { DependentSyncService } from './dependent-sync.service';

const TENANT = 't1';

const snapshot: ServiceSnapshot = {
  entityId: 'device1',
  entityVariantId: null,
  serviceTemplateId: 'tpl1',
  serviceOptionId: 'o1',
  name: 'Screen',
  slug: 'screen',
  sku: null,
  price: 1000,
  priceIsFrom: false,
  isActive: true,
};

const serviceEvent = (
  action: 'created' | 'updated' | 'deleted',
  previous?: ServiceSnapshot,
): SyncEvent => ({
  tenantId: TENANT,
  resourceType: 'service',
  resourceId: 's1',
  action,
  timestamp: new Date(),
  data: null,
  previous,
});

describe('DependentSyncService', () => {
  const setup = (current: Record<string, unknown> | null) => {
    const prisma = {
      mappingSet: {
        findMany: jest.fn().mockResolvedValue([
          {
            resourceType: 'node',
            nodeTypeFilter: ['service'],
            fieldMappings: [{ internalField: 'entity.services[].id' }],
          },
          {
            resourceType: 'service',
            nodeTypeFilter: [],
            fieldMappings: [{ internalField: 'relatedServices[].id' }],
          },
        ]),
      },
      service: {
        findFirst: jest.fn().mockResolvedValue(current),
        // Sibling repairs; the changed one is excluded by the query and again here
        findMany: jest.fn().mockResolvedValue([{ id: 's2' }, { id: 's1' }]),
      },
      node: { findMany: jest.fn().mockResolvedValue([{ id: 'laga-device1' }]) },
    };
    const eventBus = { publishDependentSync: jest.fn() };
    const service = new DependentSyncService(
      prisma as never,
      eventBus as never,
    );
    const published = () =>
      eventBus.publishDependentSync.mock.calls.map(
        ([event]: [SyncEvent]) => `${event.resourceType}:${event.resourceId}`,
      );
    return { prisma, eventBus, service, published };
  };

  it('queues the device’s service node and sibling repairs for a new repair', async () => {
    const { eventBus, service, published } = setup({
      ...snapshot,
      price: { toString: () => '1000' },
    });
    await service.scheduleDependents(serviceEvent('created'));

    expect(published().sort()).toEqual(['node:laga-device1', 'service:s2']);
    expect(eventBus.publishDependentSync).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT,
        resourceType: 'node',
        resourceId: 'laga-device1',
        action: 'updated',
        data: null,
        metadata: { dependentOf: 'service:s1' },
      }),
      DEPENDENT_SYNC_DELAY_MS,
    );
  });

  it('queues nothing for a price change', async () => {
    const { prisma, service, published } = setup({ ...snapshot, price: 1200 });
    await service.scheduleDependents(serviceEvent('updated', snapshot));

    expect(prisma.node.findMany).not.toHaveBeenCalled();
    expect(published()).toEqual([]);
  });

  it('re-syncs the device page’s list and structured data when a price becomes a starting price', async () => {
    const changed = { ...snapshot, priceIsFrom: true };
    for (const internalField of ['entity.services[].priceIsFrom', 'jsonLd']) {
      const { prisma, service, published } = setup(changed);
      prisma.mappingSet.findMany.mockResolvedValue([
        {
          resourceType: 'node',
          nodeTypeFilter: ['service'],
          fieldMappings: [{ internalField }],
        },
      ]);
      await service.scheduleDependents(serviceEvent('updated', snapshot));
      expect(published()).toEqual(['node:laga-device1']);
    }
  });

  it('finds a deleted repair’s lists from the snapshot sent with the event', async () => {
    const { prisma, service, published } = setup(null);
    await service.scheduleDependents(serviceEvent('deleted', snapshot));

    expect(prisma.service.findFirst).not.toHaveBeenCalled();
    const [[nodeQuery]] = prisma.node.findMany.mock.calls as [
      [{ where: { entityId: unknown } }],
    ];
    expect(nodeQuery.where.entityId).toEqual({ in: ['device1'] });
    expect(published().sort()).toEqual(['node:laga-device1', 'service:s2']);
  });

  it('does nothing for a tenant without mapping sets', async () => {
    const { prisma, service, published } = setup(snapshot);
    prisma.mappingSet.findMany.mockResolvedValue([]);
    await service.scheduleDependents(serviceEvent('created'));

    expect(prisma.service.findFirst).not.toHaveBeenCalled();
    expect(published()).toEqual([]);
  });
});

describe('DependentSyncService.scheduleLookupDependents', () => {
  it('re-syncs the repairs of an edited template, debounced', async () => {
    const prisma = {
      mappingSet: {
        findMany: jest.fn().mockResolvedValue([
          {
            resourceType: 'service',
            nodeTypeFilter: [],
            fieldMappings: [{ internalField: 'serviceTemplate.description' }],
          },
        ]),
      },
      service: {
        findMany: jest.fn().mockResolvedValue([{ id: 's1' }, { id: 's2' }]),
      },
    };
    const eventBus = { publishDependentSync: jest.fn() };
    const service = new DependentSyncService(
      prisma as never,
      eventBus as never,
    );

    await service.scheduleLookupDependents({
      tenantId: TENANT,
      lookupType: 'serviceTemplate',
      lookupId: 'tpl1',
      changedColumns: ['description'],
      timestamp: new Date(),
    });

    const published = (
      eventBus.publishDependentSync.mock.calls as [SyncEvent, number][]
    ).map(([event, delay]) => [
      event.resourceType,
      event.resourceId,
      event.metadata?.dependentOf,
      delay,
    ]);
    expect(published).toEqual([
      ['service', 's1', 'serviceTemplate:tpl1', DEPENDENT_SYNC_DELAY_MS],
      ['service', 's2', 'serviceTemplate:tpl1', DEPENDENT_SYNC_DELAY_MS],
    ]);
  });
});
