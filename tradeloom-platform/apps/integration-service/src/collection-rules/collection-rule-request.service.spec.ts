import type { CollectionRuleRequest } from '@app/shared';
import {
  CollectionNotReadyError,
  CollectionRuleRequestService,
} from './collection-rule-request.service';

const request: CollectionRuleRequest = {
  tenantId: 't1',
  nodeId: 'n1',
  provider: 'shopify',
  matchPolicy: 'all',
  rules: [{ column: 'tag', relation: 'equals', condition: 'Galaxy S24' }],
  draftId: 'd1',
  timestamp: new Date(),
};

function setup() {
  const prisma = {
    syncResource: { findFirst: jest.fn().mockResolvedValue({ id: 'sr1' }) },
    node: { findFirst: jest.fn().mockResolvedValue({ id: 'n1' }) },
    collectionRuleOverride: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const overrides = { create: jest.fn(), update: jest.fn() };
  const eventBus = { publishDependentSync: jest.fn() };
  const service = new CollectionRuleRequestService(
    prisma as never,
    overrides as never,
    eventBus as never,
  );
  return { prisma, overrides, eventBus, service };
}

describe('CollectionRuleRequestService.apply', () => {
  it('sets the rule on the page’s collection and re-syncs the page', async () => {
    const { prisma, overrides, eventBus, service } = setup();
    await service.apply(request);

    expect(prisma.syncResource.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 't1',
          resourceType: 'node',
          resourceId: 'n1',
          targetType: 'collection',
        }) as unknown,
      }),
    );
    expect(overrides.create).toHaveBeenCalledWith('t1', {
      provider: 'shopify',
      syncResourceId: 'sr1',
      matchPolicy: 'all',
      rules: request.rules,
      isActive: true,
    });
    expect(eventBus.publishDependentSync).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        resourceType: 'node',
        resourceId: 'n1',
        data: null,
        metadata: { dependentOf: 'collection_rule:d1' },
      }),
      expect.any(Number),
    );
  });

  it('replaces an existing override of the collection', async () => {
    const { prisma, overrides, service } = setup();
    prisma.collectionRuleOverride.findFirst.mockResolvedValue({ id: 'o1' });
    await service.apply(request);
    expect(overrides.update).toHaveBeenCalledWith(
      't1',
      'o1',
      expect.objectContaining({ matchPolicy: 'all', isActive: true }),
    );
    expect(overrides.create).not.toHaveBeenCalled();
  });

  it('throws while the page has no collection yet, so the job is retried', async () => {
    const { prisma, eventBus, service } = setup();
    prisma.syncResource.findFirst.mockResolvedValue(null);
    await expect(service.apply(request)).rejects.toBeInstanceOf(
      CollectionNotReadyError,
    );
    expect(eventBus.publishDependentSync).not.toHaveBeenCalled();
  });

  it('gives up quietly when the page was deleted', async () => {
    const { prisma, overrides, service } = setup();
    prisma.syncResource.findFirst.mockResolvedValue(null);
    prisma.node.findFirst.mockResolvedValue(null);
    await expect(service.apply(request)).resolves.toBeUndefined();
    expect(overrides.create).not.toHaveBeenCalled();
  });
});
