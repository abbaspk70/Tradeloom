import type { Job } from 'bullmq';
import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { SyncEvent } from '@app/shared';
import { SyncProcessorService } from './sync-processor.service';
import { ShopifySyncTarget } from '../providers/shopify/shopify-sync-target';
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
      syncResource: { count: jest.fn().mockResolvedValue(0) },
    };
    const orchestrator = { onStage1ResourceComplete: jest.fn() };
    const dependentSync = { scheduleDependents: jest.fn() };
    const service = new SyncProcessorService(
      { read: () => ({}) } as unknown as ConnectionCredentialsService,
      prisma as unknown as PrismaService,
      // mapping, provider registry, logs, Shopify sync target, field filter
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      orchestrator as unknown as TwoStageSyncOrchestratorService,
      {} as never,
      {} as never,
      dependentSync as never,
    );
    const run = (j: Job<SyncEvent>) =>
      (
        service as unknown as {
          processSyncJob(j: Job<SyncEvent>): Promise<void>;
        }
      ).processSyncJob(j);
    const failed = (j: Job<SyncEvent>) =>
      (
        service as unknown as { onJobFailed(j: Job<SyncEvent>): Promise<void> }
      ).onJobFailed(j);
    return { prisma, orchestrator, dependentSync, run, failed };
  };

  it('syncs a bulk job to its operation’s provider only and counts it once', async () => {
    const { prisma, orchestrator, dependentSync, run } = setup();
    await run(job(bulkEvent()));

    // Bulk sync covers every resource already
    expect(dependentSync.scheduleDependents).not.toHaveBeenCalled();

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

  it('counts a job BullMQ failed for stalling, which never ran processSyncJob', async () => {
    const { orchestrator, failed } = setup();

    // An ordinary failure was already counted (or will be retried) by processSyncJob
    await failed(job(bulkEvent(), 4));
    expect(orchestrator.onStage1ResourceComplete).not.toHaveBeenCalled();

    const stalled = Object.assign(job(bulkEvent()), {
      deferredFailure: 'job stalled more than allowable limit',
    });
    await failed(stalled);
    expect(orchestrator.onStage1ResourceComplete).toHaveBeenCalledWith('op1');
  });

  it('does not count jobs outside a bulk operation', async () => {
    const { orchestrator, run } = setup();
    const event = { ...bulkEvent(), metadata: undefined } as SyncEvent;
    await run(job(event));
    expect(orchestrator.onStage1ResourceComplete).not.toHaveBeenCalled();
  });
});

describe('SyncProcessorService sync statuses', () => {
  const event = (action: 'updated' | 'deleted'): SyncEvent =>
    ({
      tenantId: TENANT,
      resourceType: 'node',
      resourceId: 'n1',
      action,
      timestamp: new Date(),
      data: { slug: 'n1', nodeType: { key: 'service' } },
    }) as unknown as SyncEvent;

  const setup = (
    targetType: string,
    targetSubtype: string | null = null,
    api: Record<string, jest.Mock> = {},
  ) => {
    const prisma = {
      externalConnection: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'c1', provider: 'shopify', credentials: {} },
          ]),
      },
      mappingSet: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ms1',
            targetType,
            targetSubtype,
            nodeTypeFilter: [],
            fieldMappings: [],
          },
        ]),
      },
      // No template suffix configured
      syncTargetConfig: { findFirst: jest.fn().mockResolvedValue(null) },
      syncResource: {
        // No collection row from an earlier sync
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({ id: 'sr1', externalId: null }),
        findFirst: jest.fn().mockResolvedValue({
          id: 'sr1',
          externalId: 'gid://shopify/Metaobject/1',
        }),
        update: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({}),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const logs = { create: jest.fn().mockResolvedValue({}) };
    const ruleResolver = {
      hasActiveTemplate: jest.fn().mockResolvedValue(false),
    };
    const sourceData = {
      load: jest
        .fn()
        .mockResolvedValue({ id: 'n1', nodeType: { key: 'service' } }),
    };
    const dependentSync = { scheduleDependents: jest.fn() };
    const service = new SyncProcessorService(
      { read: () => ({}) } as unknown as ConnectionCredentialsService,
      prisma as unknown as PrismaService,
      {} as never,
      {
        transformRecordAsync: () => Promise.resolve({ data: {}, errors: [] }),
      } as never,
      logs as never,
      // The real Shopify sync target over a stubbed Shopify API
      new ShopifySyncTarget(
        {
          deleteMetaobject: jest
            .fn()
            .mockRejectedValue(new Error('Shopify timeout')),
          ...api,
        } as never,
        // No collection rule template for this resource
        { getResolvedRules: () => Promise.resolve(null) } as never,
      ),
      {} as never,
      {} as never,
      ruleResolver as never,
      sourceData as never,
      dependentSync as never,
    );
    const run = (e: SyncEvent) =>
      (
        service as unknown as {
          processSyncJob(j: Job<SyncEvent>): Promise<void>;
        }
      ).processSyncJob(job(e));
    return { prisma, ruleResolver, sourceData, dependentSync, run };
  };

  it('does not attempt or record a collection for a type without a rule template', async () => {
    const { prisma, ruleResolver, run } = setup('collection');
    await run(event('updated'));

    expect(ruleResolver.hasActiveTemplate).toHaveBeenCalledWith(
      TENANT,
      'shopify',
      'node',
      'service',
    );
    expect(prisma.syncResource.upsert).not.toHaveBeenCalled();
    expect(prisma.syncResource.update).not.toHaveBeenCalled();
  });

  it('attempts a collection for a type with a rule template', async () => {
    const { prisma, ruleResolver, run } = setup('collection');
    ruleResolver.hasActiveTemplate.mockResolvedValue(true);
    await run(event('updated'));
    expect(prisma.syncResource.upsert).toHaveBeenCalled();
  });

  it('marks a sync that created nothing in Shopify as skipped, not synced', async () => {
    const { prisma, run } = setup('collection');
    // Synced to a collection before, but no rules resolve now
    prisma.syncResource.findUnique.mockResolvedValue({ id: 'sr1' });
    await run(event('updated'));

    const statuses = prisma.syncResource.update.mock.calls.map(
      ([args]: [{ data: { syncStatus?: string } }]) => args.data.syncStatus,
    );
    expect(statuses).toEqual(['skipped']);
  });

  it('keeps the record as delete_failed when Shopify rejects the delete', async () => {
    const { prisma, run } = setup('metaobject');
    await run(event('deleted'));

    expect(prisma.syncResource.update).toHaveBeenCalledWith({
      where: { id: 'sr1' },
      data: { syncStatus: 'delete_failed', errorMessage: 'Shopify timeout' },
    });
    expect(prisma.syncResource.delete).not.toHaveBeenCalled();
  });

  it('saves a metaobject through its stored Shopify id, so a renamed slug renames it', async () => {
    const saveMetaobject = jest
      .fn()
      .mockResolvedValue({ id: 'gid://shopify/Metaobject/7', handle: 'n1' });
    const { prisma, run } = setup('metaobject', 'page', { saveMetaobject });
    prisma.syncResource.upsert.mockResolvedValue({
      id: 'sr1',
      externalId: 'gid://shopify/Metaobject/7',
    });

    await run(event('updated'));

    expect(saveMetaobject).toHaveBeenCalledWith(
      {},
      'page',
      'n1',
      {},
      undefined,
      'gid://shopify/Metaobject/7',
    );
  });

  it('schedules the dependents of a change after syncing it', async () => {
    const { prisma, dependentSync, run } = setup('metaobject');
    prisma.syncResource.count.mockResolvedValue(1);
    const changed = event('updated');
    await run(changed);

    expect(prisma.syncResource.upsert).toHaveBeenCalled();
    expect(dependentSync.scheduleDependents).toHaveBeenCalledWith(changed);
  });

  it('treats the first provider object of a resource as a create for its dependents', async () => {
    const { prisma, dependentSync, run } = setup('metaobject');
    // No Shopify object before this sync (an earlier create was rejected), one after
    prisma.syncResource.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    await run(event('updated'));

    expect(dependentSync.scheduleDependents).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'created' }),
    );
  });

  it('syncs a dependent with its current data and schedules nothing further', async () => {
    const { prisma, sourceData, dependentSync, run } = setup('metaobject');
    await run({
      ...event('updated'),
      data: null,
      metadata: { dependentOf: 'service:s1' },
    });

    expect(sourceData.load).toHaveBeenCalledWith(TENANT, 'node', 'n1');
    expect(prisma.syncResource.upsert).toHaveBeenCalled();
    expect(dependentSync.scheduleDependents).not.toHaveBeenCalled();
  });

  it('skips a dependent deleted before its job ran', async () => {
    const { prisma, sourceData, run } = setup('metaobject');
    sourceData.load.mockRejectedValue(new NotFoundException('gone'));
    await run({
      ...event('updated'),
      data: null,
      metadata: { dependentOf: 'service:s1' },
    });

    expect(prisma.externalConnection.findMany).not.toHaveBeenCalled();
    expect(prisma.syncResource.upsert).not.toHaveBeenCalled();
  });
});
