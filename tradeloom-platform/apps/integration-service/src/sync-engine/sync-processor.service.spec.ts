import type { Job } from 'bullmq';
import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { SyncEvent } from '@app/shared';
import { SyncProcessorService } from './sync-processor.service';
import { MappingSyncService } from './mapping-sync.service';
import { SyncDeleteService } from './sync-delete.service';
import { SyncFollowUpService } from './sync-follow-up.service';
import { ShopifySyncTarget } from '../providers/shopify/shopify-sync-target';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { TwoStageSyncOrchestratorService } from './orchestrator/two-stage-sync-orchestrator.service';
import { ShopifyTransientError } from '../providers/shopify/shopify-errors';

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
      {} as never,
      orchestrator as unknown as TwoStageSyncOrchestratorService,
      new MappingSyncService(
        prisma as unknown as PrismaService,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      ),
      new SyncDeleteService(
        prisma as unknown as PrismaService,
        {} as never,
        {} as never,
        { redirectDeletedRepair: () => Promise.resolve() } as never,
      ),
      new SyncFollowUpService(
        prisma as unknown as PrismaService,
        { publishRetrySync: jest.fn() } as never,
        {} as never,
        dependentSync as never,
      ),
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
  const event = (action: 'created' | 'updated' | 'deleted'): SyncEvent =>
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
    const eventBus = {
      publishRetrySync: jest.fn(),
      publishDependentSync: jest.fn(),
    };
    const registry = {
      transformRecordAsync: jest
        .fn()
        .mockResolvedValue({ data: {}, errors: [] as string[] }),
    };
    const service = new SyncProcessorService(
      { read: () => ({}) } as unknown as ConnectionCredentialsService,
      prisma as unknown as PrismaService,
      logs as never,
      {} as never,
      new MappingSyncService(
        prisma as unknown as PrismaService,
        registry as never,
        logs as never,
        new ShopifySyncTarget(
          {
            deleteMetaobject: jest
              .fn()
              .mockRejectedValue(new Error('Shopify timeout')),
            getMetaobjectCapabilities: () =>
              Promise.resolve({ pagePrefix: null, publishable: false }),
            ...api,
          } as never,

          { getResolvedRules: () => Promise.resolve(null) } as never,
        ),
        {} as never,
        ruleResolver as never,
      ),
      new SyncDeleteService(
        prisma as unknown as PrismaService,
        logs as never,
        new ShopifySyncTarget(
          {
            deleteMetaobject: jest
              .fn()
              .mockRejectedValue(new Error('Shopify timeout')),
            getMetaobjectCapabilities: () =>
              Promise.resolve({ pagePrefix: null, publishable: false }),
            ...api,
          } as never,

          { getResolvedRules: () => Promise.resolve(null) } as never,
        ),
        { redirectDeletedRepair: () => Promise.resolve() } as never,
      ),
      new SyncFollowUpService(
        prisma as unknown as PrismaService,
        eventBus as never,
        sourceData as never,
        dependentSync as never,
      ),
    );
    const run = (e: SyncEvent, attemptsMade = 0) =>
      (
        service as unknown as {
          processSyncJob(j: Job<SyncEvent>): Promise<void>;
        }
      ).processSyncJob(job(e, attemptsMade));
    return {
      prisma,
      ruleResolver,
      sourceData,
      dependentSync,
      eventBus,
      registry,
      logs,
      run,
    };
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

  describe('retries after a transient Shopify error', () => {
    const transient = () =>
      new ShopifyTransientError('Shopify API error: 503', true);
    // A metaobject plus a target type that is not implemented (skipped, no API call)
    const twoTargets = (prisma: ReturnType<typeof setup>['prisma']) =>
      prisma.mappingSet.findMany.mockResolvedValue(
        ['metaobject', 'product'].map((targetType, i) => ({
          id: `ms${i}`,
          targetType,
          targetSubtype: targetType === 'metaobject' ? 'page' : null,
          nodeTypeFilter: [],
          fieldMappings: [],
        })),
      );
    const retryEvent = () =>
      ({
        ...event('updated'),
        data: null,
        metadata: { retryFailed: true, provider: 'shopify' },
      }) as SyncEvent;

    it('queues one retry for the resource and still runs the other targets', async () => {
      const saveMetaobject = jest.fn().mockRejectedValue(transient());
      const { prisma, eventBus, run } = setup('metaobject', 'page', {
        saveMetaobject,
      });
      twoTargets(prisma);

      await expect(run(event('updated'))).resolves.toBeUndefined();

      expect(prisma.syncResource.upsert).toHaveBeenCalledTimes(2);
      expect(prisma.syncResource.update).toHaveBeenCalledWith({
        where: { id: 'sr1' },
        data: { syncStatus: 'failed', errorMessage: 'Shopify API error: 503' },
      });
      expect(eventBus.publishRetrySync).toHaveBeenCalledTimes(1);
      expect(eventBus.publishRetrySync).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: TENANT,
          resourceType: 'node',
          resourceId: 'n1',
          data: null,
          metadata: { retryFailed: true, provider: 'shopify' },
        }),
      );
    });

    it('does not retry a permanent error', async () => {
      const saveMetaobject = jest
        .fn()
        .mockRejectedValue(
          new Error("Failed to upsert metaobject: SKU can't be blank"),
        );
      const { eventBus, run } = setup('metaobject', 'page', { saveMetaobject });
      await run(event('updated'));
      expect(eventBus.publishRetrySync).not.toHaveBeenCalled();
    });

    it('a retry syncs only the failed targets, with current data', async () => {
      const saveMetaobject = jest
        .fn()
        .mockResolvedValue({ id: 'gid://shopify/Metaobject/1', handle: 'n1' });
      const { prisma, sourceData, eventBus, dependentSync, run } = setup(
        'metaobject',
        'page',
        { saveMetaobject },
      );
      twoTargets(prisma);
      (prisma.syncResource as Record<string, jest.Mock>).findMany = jest
        .fn()
        .mockResolvedValue([{ targetType: 'metaobject' }]);
      prisma.syncResource.count.mockResolvedValue(1);

      await run(retryEvent());

      expect(sourceData.load).toHaveBeenCalledWith(TENANT, 'node', 'n1');
      expect(prisma.syncResource.upsert).toHaveBeenCalledTimes(1);
      expect(saveMetaobject).toHaveBeenCalledTimes(1);
      expect(eventBus.publishRetrySync).not.toHaveBeenCalled();
      // Its change's dependents were scheduled by the original job
      expect(dependentSync.scheduleDependents).not.toHaveBeenCalled();
    });

    it('a retry fails on another transient error, so its backoff applies', async () => {
      const saveMetaobject = jest.fn().mockRejectedValue(transient());
      const { prisma, eventBus, run } = setup('metaobject', 'page', {
        saveMetaobject,
      });
      (prisma.syncResource as Record<string, jest.Mock>).findMany = jest
        .fn()
        .mockResolvedValue([{ targetType: 'metaobject' }]);

      await expect(run(retryEvent())).rejects.toBeInstanceOf(
        ShopifyTransientError,
      );
      expect(eventBus.publishRetrySync).not.toHaveBeenCalled();
    });

    it('reports a retry that used up its attempts, and only then', async () => {
      const saveMetaobject = jest.fn().mockRejectedValue(transient());
      const { prisma, logs, run } = setup('metaobject', 'page', {
        saveMetaobject,
      });
      (prisma.syncResource as Record<string, jest.Mock>).findMany = jest
        .fn()
        .mockResolvedValue([{ targetType: 'metaobject' }]);
      const gaveUp = () =>
        (logs.create.mock.calls as [string, { message: string }][]).filter(
          ([, entry]) => entry.message.startsWith('Gave up retrying'),
        );

      // Attempt 4 of 5: BullMQ will try again
      await expect(run(retryEvent(), 3)).rejects.toBeInstanceOf(
        ShopifyTransientError,
      );
      expect(gaveUp()).toHaveLength(0);

      // Attempt 5 of 5
      await expect(run(retryEvent(), 4)).rejects.toBeInstanceOf(
        ShopifyTransientError,
      );
      expect(gaveUp()).toEqual([
        [
          TENANT,
          expect.objectContaining({
            provider: 'shopify',
            resourceType: 'node',
            resourceId: 'n1',
            level: 'error',
            message: expect.stringContaining('after 5 attempts') as unknown,
          }),
        ],
      ]);
    });

    it('a retry that creates the first Shopify object refreshes the lists holding it', async () => {
      const saveMetaobject = jest
        .fn()
        .mockResolvedValue({ id: 'gid://shopify/Metaobject/1', handle: 'n1' });
      const { prisma, dependentSync, run } = setup('metaobject', 'page', {
        saveMetaobject,
      });
      (prisma.syncResource as Record<string, jest.Mock>).findMany = jest
        .fn()
        .mockResolvedValue([{ targetType: 'metaobject' }]);
      prisma.syncResource.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(1);

      await run(retryEvent());

      expect(dependentSync.scheduleDependents).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'created' }),
      );
    });
  });

  describe('failure reasons', () => {
    it('stores why a target failed', async () => {
      const saveMetaobject = jest
        .fn()
        .mockRejectedValue(
          new Error("Failed to upsert metaobject: SKU can't be blank"),
        );
      const { prisma, run } = setup('metaobject', 'repairs', {
        saveMetaobject,
      });
      await run(event('updated'));

      expect(prisma.syncResource.update).toHaveBeenCalledWith({
        where: { id: 'sr1' },
        data: {
          syncStatus: 'failed',
          errorMessage: "Failed to upsert metaobject: SKU can't be blank",
        },
      });
    });

    it('syncs without fields that failed to transform, and says which', async () => {
      const saveMetaobject = jest
        .fn()
        .mockResolvedValue({ id: 'gid://shopify/Metaobject/1', handle: 'n1' });
      const { prisma, registry, logs, run } = setup('metaobject', 'page', {
        saveMetaobject,
      });
      registry.transformRecordAsync.mockResolvedValue({
        data: { fields: { name: 'A' } },
        errors: ['Image upload error for image: Download refused'],
      });
      await run(event('updated'));

      expect(prisma.syncResource.update).toHaveBeenLastCalledWith({
        where: { id: 'sr1' },
        data: expect.objectContaining({
          syncStatus: 'synced',
          errorMessage: 'Image upload error for image: Download refused',
        }) as unknown,
      });
      expect(logs.create).toHaveBeenCalledWith(
        TENANT,
        expect.objectContaining({ level: 'warning' }),
      );
    });

    it('marks the target failed when the transform itself fails, so a retry finds it', async () => {
      const { prisma, registry, eventBus, run } = setup('metaobject', 'page');
      registry.transformRecordAsync.mockRejectedValue(
        new ShopifyTransientError('Rate limited by Shopify', false),
      );
      await run(event('updated'));

      expect(prisma.syncResource.update).toHaveBeenCalledWith({
        where: { id: 'sr1' },
        data: { syncStatus: 'failed', errorMessage: 'Rate limited by Shopify' },
      });
      expect(eventBus.publishRetrySync).toHaveBeenCalledTimes(1);
    });
  });

  describe('a resource whose targets reference each other', () => {
    const saved = () =>
      jest
        .fn()
        .mockResolvedValue({ id: 'gid://shopify/Metaobject/1', handle: 'n1' });

    it('syncs again once when a new object appears next to another', async () => {
      const { prisma, eventBus, run } = setup('metaobject', 'page', {
        saveMetaobject: saved(),
      });
      // The page existed; this job added the collection
      prisma.syncResource.count
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(2);
      await run(event('updated'));

      expect(eventBus.publishDependentSync).toHaveBeenCalledTimes(1);
      const [selfSync] = eventBus.publishDependentSync.mock.calls[0] as [
        SyncEvent,
      ];
      expect(selfSync).toMatchObject({
        resourceType: 'node',
        resourceId: 'n1',
        action: 'updated',
        data: null,
        metadata: { dependentOf: 'node:n1' },
      });
    });

    it('does not for a first and only object', async () => {
      const { prisma, eventBus, dependentSync, run } = setup(
        'metaobject',
        'page',
        { saveMetaobject: saved() },
      );
      prisma.syncResource.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(1);
      await run(event('created'));

      expect(eventBus.publishDependentSync).not.toHaveBeenCalled();
      expect(dependentSync.scheduleDependents).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'created' }),
      );
    });
  });

  it('does not store references to records not synced yet as field errors', async () => {
    const { prisma, registry, run } = setup('metaobject', 'page', {
      saveMetaobject: jest
        .fn()
        .mockResolvedValue({ id: 'gid://shopify/Metaobject/1', handle: 'n1' }),
    });
    registry.transformRecordAsync.mockResolvedValue({
      data: { fields: { name: 'A' } },
      errors: [
        "Referenced node (n1) with targetType 'collection' has not been synced yet. If it never will be, verify the targetType.",
        'Some referenced resources has not been synced yet: node:n2',
        'Image upload error for image: Download refused',
      ],
    });
    await run(event('updated'));

    expect(prisma.syncResource.update).toHaveBeenLastCalledWith({
      where: { id: 'sr1' },
      data: expect.objectContaining({
        syncStatus: 'synced',
        errorMessage: 'Image upload error for image: Download refused',
      }) as unknown,
    });
  });
});
