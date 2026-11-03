import type { Job } from 'bullmq';
import { PrismaService } from '@app/shared';
import type { SyncEvent } from '@app/shared';
import { SyncProcessorService } from './sync-processor.service';
import { MappingSyncService } from './mapping-sync.service';
import { SyncDeleteService } from './sync-delete.service';
import { SyncFollowUpService } from './sync-follow-up.service';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { ShopifySyncTarget } from '../providers/shopify/shopify-sync-target';
import { ShopifyTransientError } from '../providers/shopify/shopify-errors';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { TwoStageSyncOrchestratorService } from './orchestrator/two-stage-sync-orchestrator.service';

// The service imports ProviderRegistry for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

// Pins the processor's whole job flow (database, Shopify, logs, queued follow-ups) for
// a run of jobs on one product node, so splitting the processor cannot change it unnoticed
const TENANT = '11111111-1111-4111-8111-111111111111';

type Row = Record<string, unknown> & { id: string; targetType: string };

// Dates differ per run; everything else must match
const scrub = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_key, v: unknown) =>
      typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? '<date>' : v,
    ),
  );

function world() {
  const calls: unknown[] = [];
  const record = (name: string, args: unknown, result: unknown) => {
    calls.push([name, scrub(args)]);
    return result instanceof Error
      ? Promise.reject(result)
      : Promise.resolve(result);
  };
  // A tiny SyncResource table for the one node, keyed by target type
  const rows = new Map<string, Row>();
  const byTarget = (where: Record<string, unknown>) => {
    const key = (where.tenantId_provider_resourceType_resourceId_targetType ??
      where) as { targetType?: string };
    return key.targetType
      ? (rows.get(key.targetType) ?? null)
      : ([...rows.values()][0] ?? null);
  };
  const byId = (id: string) => [...rows.values()].find((r) => r.id === id);

  const prisma = {
    externalConnection: {
      findMany: jest.fn((a: unknown) =>
        record('externalConnection.findMany', a, [
          { id: 'c1', provider: 'shopify', credentials: {} },
        ]),
      ),
    },
    mappingSet: {
      findMany: jest.fn((a: unknown) =>
        record('mappingSet.findMany', a, [
          {
            id: 'ms1',
            targetType: 'metaobject',
            targetSubtype: 'category',
            nodeTypeFilter: ['service'],
            fieldMappings: [
              {
                internalField: 'name',
                externalField: 'fields.name',
                transformer: 'string',
                config: null,
                enabled: true,
              },
            ],
          },
          {
            id: 'ms2',
            targetType: 'collection',
            targetSubtype: null,
            nodeTypeFilter: [],
            fieldMappings: [
              {
                internalField: 'title',
                externalField: 'title',
                transformer: 'string',
                config: null,
                enabled: true,
              },
            ],
          },
        ]),
      ),
    },
    syncTargetConfig: {
      findFirst: jest.fn((a: unknown) =>
        record('syncTargetConfig.findFirst', a, null),
      ),
    },
    syncResource: {
      findUnique: jest.fn((a: { where: Record<string, unknown> }) =>
        record('syncResource.findUnique', a, byTarget(a.where)),
      ),
      findFirst: jest.fn((a: { where: Record<string, unknown> }) =>
        record('syncResource.findFirst', a, byTarget(a.where)),
      ),
      findMany: jest.fn((a: { where: { syncStatus?: string } }) =>
        record(
          'syncResource.findMany',
          a,
          [...rows.values()].filter(
            (r) => !a.where.syncStatus || r.syncStatus === a.where.syncStatus,
          ),
        ),
      ),
      count: jest.fn((a: unknown) =>
        record(
          'syncResource.count',
          a,
          [...rows.values()].filter((r) => r.externalId).length,
        ),
      ),
      upsert: jest.fn(
        (a: {
          where: Record<string, unknown>;
          create: Record<string, unknown> & { targetType: string };
          update: Record<string, unknown>;
        }) => {
          const existing = byTarget(a.where);
          const row = existing
            ? Object.assign(existing, a.update)
            : {
                externalId: null,
                externalHandle: null,
                ...a.create,
                id: `sr-${a.create.targetType}`,
              };
          rows.set(row.targetType, row);
          return record('syncResource.upsert', a, { ...row });
        },
      ),
      update: jest.fn(
        (a: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = byId(a.where.id);
          if (row) Object.assign(row, a.data);
          return record('syncResource.update', a, { ...row });
        },
      ),
      delete: jest.fn((a: { where: { id: string } }) => {
        const row = byId(a.where.id);
        if (row) rows.delete(row.targetType);
        return record('syncResource.delete', a, row);
      }),
    },
  };
  let collectionFails = false;
  const api = {
    getMetaobjectCapabilities: () =>
      Promise.resolve({ pagePrefix: null, publishable: false }),
    saveMetaobject: jest.fn((...a: unknown[]) =>
      record('shopify.saveMetaobject', a, {
        id: 'gid://shopify/Metaobject/1',
        handle: 'laga',
      }),
    ),
    saveCollection: jest.fn((...a: unknown[]) =>
      record(
        'shopify.saveCollection',
        a,
        collectionFails
          ? new ShopifyTransientError('Shopify API error: 503', true)
          : { id: 'gid://shopify/Collection/2', handle: 'laga' },
      ),
    ),
    publishCollection: jest.fn((...a: unknown[]) =>
      record('shopify.publishCollection', a, { success: true }),
    ),
    deleteMetaobject: jest.fn((...a: unknown[]) =>
      record('shopify.deleteMetaobject', a, true),
    ),
    deleteCollection: jest.fn((...a: unknown[]) =>
      record('shopify.deleteCollection', a, true),
    ),
    deleteProduct: jest.fn((...a: unknown[]) =>
      record('shopify.deleteProduct', a, true),
    ),
  };
  const ruleResolver = {
    hasActiveTemplate: jest.fn((...a: unknown[]) =>
      record('rules.hasActiveTemplate', a, true),
    ),
    getResolvedRules: jest.fn((...a: unknown[]) =>
      record('rules.getResolvedRules', a, {
        appliedDisjunctively: true,
        rules: [{ column: 'TAG', relation: 'EQUALS', condition: 'Laga' }],
      }),
    ),
  };
  const logs = {
    create: jest.fn((...a: unknown[]) => record('logs.create', a, {})),
  };
  const registry = {
    transformRecordAsync: jest.fn((...a: unknown[]) =>
      record('registry.transformRecordAsync', a.slice(0, 3), {
        data: { title: 'Laga', fields: { name: 'Laga' } },
        errors: [],
      }),
    ),
  };
  const sourceData = {
    load: jest.fn((...a: unknown[]) =>
      record('sourceData.load', a, {
        id: 'n1',
        slug: 'laga',
        name: 'Laga',
        title: 'Laga',
        nodeType: { key: 'product' },
      }),
    ),
  };
  const dependentSync = {
    scheduleDependents: jest.fn((e: unknown) =>
      record('dependentSync.scheduleDependents', e, undefined),
    ),
  };
  const eventBus = {
    publishRetrySync: jest.fn((e: unknown) =>
      record('eventBus.publishRetrySync', e, undefined),
    ),
    publishDependentSync: jest.fn((...a: unknown[]) =>
      record('eventBus.publishDependentSync', a, undefined),
    ),
  };
  const orchestrator = {
    onStage1ResourceComplete: jest.fn((...a: unknown[]) =>
      record('orchestrator.onStage1ResourceComplete', a, undefined),
    ),
  };

  const processor = new SyncProcessorService(
    { read: () => ({}) } as unknown as ConnectionCredentialsService,
    prisma as unknown as PrismaService,
    logs as never,
    orchestrator as unknown as TwoStageSyncOrchestratorService,
    new MappingSyncService(
      prisma as unknown as PrismaService,
      registry as never,
      logs as never,
      new ShopifySyncTarget(api as never, ruleResolver as never),
      new FieldMappingFilterService(),
      ruleResolver as never,
    ),
    new SyncDeleteService(
      prisma as unknown as PrismaService,
      logs as never,
      new ShopifySyncTarget(api as never, ruleResolver as never),
      { redirectDeletedRepair: () => Promise.resolve() } as never,
    ),
    new SyncFollowUpService(
      prisma as unknown as PrismaService,
      eventBus as never,
      sourceData as never,
      dependentSync as never,
    ),
  );
  const run = async (label: string, event: SyncEvent, attemptsMade = 0) => {
    calls.push(`--- ${label}`);
    await (
      processor as unknown as {
        processSyncJob(j: Job<SyncEvent>): Promise<void>;
      }
    )
      .processSyncJob({
        id: 'j1',
        data: event,
        attemptsMade,
        opts: { attempts: 5 },
      } as Job<SyncEvent>)
      .catch((error: unknown) => calls.push(['job rejected', String(error)]));
  };
  return {
    calls,
    run,
    failCollection: (fail: boolean) => (collectionFails = fail),
  };
}

const event = (
  action: 'created' | 'updated' | 'deleted',
  extra: Partial<SyncEvent> = {},
): SyncEvent =>
  ({
    tenantId: TENANT,
    resourceType: 'node',
    resourceId: 'n1',
    action,
    timestamp: new Date('2026-01-02T03:04:05.000Z'),
    data:
      action === 'deleted'
        ? null
        : {
            id: 'n1',
            slug: 'laga',
            name: 'Laga',
            title: 'Laga',
            nodeType: { key: 'product' },
          },
    ...extra,
  }) as SyncEvent;

describe('SyncProcessorService job flow (characterization)', () => {
  it('creates, updates, retries, re-syncs as a dependent and deletes a product node', async () => {
    const { calls, run, failCollection } = world();

    await run('create: page and collection', event('created'));
    await run(
      'update',
      event('updated', { previous: { name: 'Old' } } as Partial<SyncEvent>),
    );
    failCollection(true);
    await run('update with Shopify down for the collection', event('updated'));
    failCollection(false);
    await run(
      'the retry',
      event('updated', {
        data: null,
        metadata: { retryFailed: true, provider: 'shopify' },
      }),
    );
    await run(
      'a dependent re-sync',
      event('updated', {
        data: null,
        metadata: { dependentOf: 'service:s1' },
      }),
    );
    await run(
      'a bulk Stage 1 job',
      event('updated', {
        metadata: {
          bulkOperationId: 'op1',
          syncStage: 'stage1_creation',
          provider: 'shopify',
        },
      }),
    );
    await run(
      'delete',
      event('deleted', { previous: { name: 'Laga' } } as Partial<SyncEvent>),
    );

    expect(calls).toMatchSnapshot();
  });
});

describe('SyncProcessorService: jobs queued without data', () => {
  const loads = (calls: unknown[]) =>
    calls.filter((c) => Array.isArray(c) && c[0] === 'sourceData.load');

  it('loads a create’s or update’s data when the job runs (the one builder)', async () => {
    const { calls, run } = world();
    await run('create', event('created', { data: null }));
    await run('update', event('updated', { data: null }));
    expect(loads(calls)).toEqual([
      ['sourceData.load', [TENANT, 'node', 'n1']],
      ['sourceData.load', [TENANT, 'node', 'n1']],
    ]);
    // The loaded data is what is transformed and sent
    expect(calls).toContainEqual([
      'registry.transformRecordAsync',
      expect.arrayContaining([
        expect.objectContaining({ id: 'n1', name: 'Laga' }),
      ]),
    ]);
  });

  it('never loads a delete’s data (its row is gone)', async () => {
    const { calls, run } = world();
    await run('create', event('created'));
    await run('delete', event('deleted'));
    expect(loads(calls)).toEqual([]);
  });
});
