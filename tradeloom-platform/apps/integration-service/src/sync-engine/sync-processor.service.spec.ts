import type { Job } from 'bullmq';
import { PrismaService } from '@app/shared';
import type { SyncEvent } from '@app/shared';
import { SyncProcessorService } from './sync-processor.service';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { TwoStageSyncOrchestratorService } from '../sync-orchestrator/two-stage-sync-orchestrator.service';

// The service imports ProviderRegistry for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const TENANT = '11111111-1111-4111-8111-111111111111';

const bulkEvent = (): SyncEvent =>
  ({
    tenantId: TENANT,
    resourceType: 'node',
    resourceId: 'n1',
    action: 'updated',
    timestamp: new Date(),
    data: {},
    metadata: {
      bulkOperationId: 'op1',
      syncStage: 'stage1_creation',
      provider: 'shopify',
    },
  }) as unknown as SyncEvent;

const job = (data: SyncEvent, attemptsMade = 0) =>
  ({ id: 'j1', data, attemptsMade, opts: { attempts: 5 } }) as Job<SyncEvent>;

describe('SyncProcessorService bulk progress', () => {
  const setup = () => {
    const prisma = {
      externalConnection: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'c1', provider: 'shopify', credentials: {} },
          ]),
      },
      // No mapping set for this provider: nothing to sync, the job is still done
      mappingSet: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const orchestrator = { onStage1ResourceComplete: jest.fn() };
    const service = new SyncProcessorService(
      { read: () => ({}) } as unknown as ConnectionCredentialsService,
      prisma as unknown as PrismaService,
      // mapping, provider registry, logs, Shopify API, rule resolver, field filter
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      orchestrator as unknown as TwoStageSyncOrchestratorService,
    );
    const run = (j: Job<SyncEvent>) =>
      (
        service as unknown as {
          processSyncJob(j: Job<SyncEvent>): Promise<void>;
        }
      ).processSyncJob(j);
    return { prisma, orchestrator, run };
  };

  it('syncs a bulk job to its operation’s provider only and counts it once', async () => {
    const { prisma, orchestrator, run } = setup();
    await run(job(bulkEvent()));

    expect(prisma.externalConnection.findMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, isActive: true, provider: 'shopify' },
    });
    expect(orchestrator.onStage1ResourceComplete).toHaveBeenCalledTimes(1);
    expect(orchestrator.onStage1ResourceComplete).toHaveBeenCalledWith('op1');
  });

  it('counts a failing job only on its final attempt', async () => {
    const { prisma, orchestrator, run } = setup();
    prisma.externalConnection.findMany.mockRejectedValue(new Error('db down'));

    await expect(run(job(bulkEvent(), 0))).rejects.toThrow('db down');
    expect(orchestrator.onStage1ResourceComplete).not.toHaveBeenCalled();

    await expect(run(job(bulkEvent(), 4))).rejects.toThrow('db down');
    expect(orchestrator.onStage1ResourceComplete).toHaveBeenCalledTimes(1);
  });

  it('does not count jobs outside a bulk operation', async () => {
    const { orchestrator, run } = setup();
    const event = { ...bulkEvent(), metadata: undefined } as SyncEvent;
    await run(job(event));
    expect(orchestrator.onStage1ResourceComplete).not.toHaveBeenCalled();
  });
});
