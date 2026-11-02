import { EventBusService } from './event-bus.service';
import { DEPENDENT_SYNC_DELAY_MS } from './events.constants';
import type { NodeSnapshot, ServiceSnapshot } from './sync-snapshots';

describe('EventBusService.announceCascade', () => {
  // The service's publish methods, without Redis queues behind them
  const setup = () => {
    const mocks = {
      publishEntityEvent: jest.fn().mockResolvedValue(undefined),
      publishNodeEvent: jest.fn().mockResolvedValue(undefined),
      publishServiceEvent: jest.fn().mockResolvedValue(undefined),
      publishDependentSync: jest.fn().mockResolvedValue(undefined),
      logger: { log: jest.fn(), error: jest.fn() },
    };
    const service = Object.assign(
      Object.create(EventBusService.prototype) as object,
      mocks,
    ) as unknown as EventBusService;
    return { service, mocks };
  };

  it('publishes a delete per removed record and a re-sync per changed one', async () => {
    const { service, mocks } = setup();
    const previous = { entityId: 'device1' } as ServiceSnapshot;
    await service.announceCascade('t1', 'entity:device1', {
      services: [{ id: 's1', previous }],
      nodes: [{ id: 'n1', previous: { slug: 'n1' } as NodeSnapshot }],
      changedNodeIds: ['laga-device1'],
    });

    expect(mocks.publishServiceEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        resourceType: 'service',
        resourceId: 's1',
        action: 'deleted',
        data: null,
        previous,
      }),
    );
    expect(mocks.publishNodeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ resourceId: 'n1', action: 'deleted' }),
    );
    expect(mocks.publishDependentSync).toHaveBeenCalledWith(
      expect.objectContaining({
        resourceType: 'node',
        resourceId: 'laga-device1',
        action: 'updated',
        metadata: { dependentOf: 'entity:device1' },
      }),
      DEPENDENT_SYNC_DELAY_MS,
    );
    expect(mocks.publishEntityEvent).not.toHaveBeenCalled();
  });

  it('publishes the rest when one fails, and reports the failure', async () => {
    const { service, mocks } = setup();
    mocks.publishServiceEvent
      .mockRejectedValueOnce(new Error('redis down'))
      .mockResolvedValue(undefined);
    await expect(
      service.announceCascade('t1', 'serviceTemplate:t1', {
        services: [
          { id: 's1', previous: {} as ServiceSnapshot },
          { id: 's2', previous: {} as ServiceSnapshot },
        ],
      }),
    ).resolves.toBeUndefined();
    expect(mocks.publishServiceEvent).toHaveBeenCalledTimes(2);
    expect(mocks.logger.error).toHaveBeenCalledWith(
      'Could not announce 1 of 2 cascade effects of serviceTemplate:t1: redis down',
    );
  });
});

describe('EventBusService.publishLookupChange', () => {
  const setup = () => {
    const lookupQueue = { add: jest.fn().mockResolvedValue(undefined) };
    const logger = { log: jest.fn(), error: jest.fn() };
    const service = Object.assign(
      Object.create(EventBusService.prototype) as object,
      { lookupQueue, logger },
    ) as unknown as EventBusService;
    return { service, lookupQueue, logger };
  };

  it('publishes the copied columns that changed', async () => {
    const { service, lookupQueue } = setup();
    await service.publishLookupChange(
      't1',
      'nodeGroup',
      {
        id: 'g1',
        name: 'Reservdelar',
        iconUrl: null,
        position: 2,
        tenantId: 't1',
      },
      {
        id: 'g1',
        name: 'Spare parts',
        iconUrl: null,
        position: 2,
        tenantId: 't1',
      },
    );
    expect(lookupQueue.add).toHaveBeenCalledWith(
      'nodeGroup.updated',
      expect.objectContaining({
        tenantId: 't1',
        lookupType: 'nodeGroup',
        lookupId: 'g1',
        changedColumns: ['name'],
      }),
      expect.objectContaining({ attempts: 5 }),
    );
  });

  it('publishes nothing when no copied column changed', async () => {
    const { service, lookupQueue } = setup();
    await service.publishLookupChange(
      't1',
      'entityVariant',
      { id: 'v1', name: 'Pro', slug: 'pro', position: 1 },
      { id: 'v1', name: 'Pro', slug: 'pro', position: 5 },
    );
    expect(lookupQueue.add).not.toHaveBeenCalled();
  });

  it('logs instead of failing the saved edit when the queue is down', async () => {
    const { service, lookupQueue, logger } = setup();
    lookupQueue.add.mockRejectedValue(new Error('redis down'));
    await expect(
      service.publishLookupChange(
        't1',
        'nodeType',
        { id: 'n1', key: 'a' },
        { id: 'n1', key: 'b' },
      ),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      'Failed to publish nodeType n1 change: redis down',
    );
  });
});

describe('EventBusService.scheduleCampaignSync', () => {
  const setup = () => {
    const queue = { add: jest.fn().mockResolvedValue(undefined) };
    const service = Object.assign(
      Object.create(EventBusService.prototype) as object,
      { serviceQueue: queue, logger: { error: jest.fn() } },
    ) as unknown as EventBusService;
    return { service, queue };
  };

  it('queues one delayed re-sync per service and moment, loaded when it runs', async () => {
    const { service, queue } = setup();
    const at = new Date(Date.now() + 60_000);
    await service.scheduleCampaignSync('t1', 's1', at);

    const [name, event, options] = queue.add.mock.calls[0] as [
      string,
      { resourceId: string; data: unknown; metadata: unknown },
      { delay: number; jobId: string; attempts: number },
    ];
    expect(name).toBe('service.updated');
    expect(event).toMatchObject({
      resourceId: 's1',
      data: null,
      metadata: { campaignAt: at.toISOString() },
    });
    expect(options.jobId).toBe(`campaign-t1-s1-${at.getTime()}`);
    expect(options.delay).toBeGreaterThan(55_000);
    expect(options.attempts).toBeGreaterThan(1);
  });

  it('queues nothing for a moment already past', async () => {
    const { service, queue } = setup();
    await service.scheduleCampaignSync('t1', 's1', new Date(Date.now() - 1));
    expect(queue.add).not.toHaveBeenCalled();
  });
});
