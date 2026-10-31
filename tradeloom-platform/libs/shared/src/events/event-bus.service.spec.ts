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
