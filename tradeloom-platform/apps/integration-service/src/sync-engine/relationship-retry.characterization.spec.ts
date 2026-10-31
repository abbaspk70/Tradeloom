import { Prisma } from '@prisma/client';
import type { PrismaService } from '@app/shared';
import { RelationshipBuilderService } from './relationship-builder.service';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import { RelationshipRetryService } from './relationship-retry.service';
import type { SourceDataService } from '../source-data/source-data.service';

// Characterization specs for the relationship retry flows (step 4 of
// docs/tech-debt/integration-service-split.md): which resources they pick, what
// they write, what they hand to buildRelationships and how they count outcomes.

// The service imports ProviderRegistry for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const TENANT = 't1';
const reference = {
  id: 'fm-ref',
  internalField: 'children[].id',
  externalField: 'fields.children',
  transformer: 'shopify_reference_gid',
  config: { resourceType: 'node', targetType: 'metaobject' },
  enabled: true,
};
const plain = {
  id: 'fm-plain',
  internalField: 'name',
  externalField: 'fields.title',
  transformer: 'string',
  config: null,
  enabled: true,
};
const mappingSet = (
  resourceType: string,
  targetType: string,
  withRef: boolean,
) => ({
  id: `ms-${resourceType}-${targetType}`,
  resourceType,
  targetType,
  fieldMappings: withRef ? [plain, reference] : [plain],
});
const syncResource = (
  id: string,
  resourceType: string,
  targetType: string,
  syncStage = 'relationships_pending',
) => ({
  id,
  resourceType,
  resourceId: `${id}-res`,
  targetType,
  externalId: `gid://shopify/X/${id}`,
  syncStage,
});

interface Call {
  model: string;
  method: string;
  args: unknown;
}

// Dates and JSON nulls are written by the flows; make them stable in snapshots
const stable = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_key, v: unknown) =>
      v === Prisma.JsonNull ? '<JsonNull>' : v,
    ),
    (_key, v: unknown) =>
      typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? '<date>' : v,
  );

const setup = (options: {
  resources: ReturnType<typeof syncResource>[];
  mappingSets: ReturnType<typeof mappingSet>[];
  finalStage: Record<string, string>;
  failing?: string[];
}) => {
  const calls: Call[] = [];
  const record =
    (model: string, method: string, answer: (args: never) => unknown) =>
    (args: never) => {
      calls.push({ model, method, args: stable(args) });
      return Promise.resolve(answer(args));
    };
  const prisma = {
    syncResource: {
      findMany: record('syncResource', 'findMany', () => options.resources),
      update: record('syncResource', 'update', () => ({})),
      findUnique: record(
        'syncResource',
        'findUnique',
        (args: { where: { id: string } }) => ({
          syncStage: options.finalStage[args.where.id],
        }),
      ),
    },
    externalConnection: {
      findFirst: record('externalConnection', 'findFirst', () => ({
        id: 'c1',
      })),
    },
    mappingSet: {
      findFirst: record(
        'mappingSet',
        'findFirst',
        (args: { where: { resourceType: string; targetType: string } }) =>
          options.mappingSets.find(
            (ms) =>
              ms.resourceType === args.where.resourceType &&
              ms.targetType === args.where.targetType,
          ) ?? null,
      ),
      findMany: record(
        'mappingSet',
        'findMany',
        (args: { where: { resourceType: string } }) =>
          options.mappingSets.filter(
            (ms) => ms.resourceType === args.where.resourceType,
          ),
      ),
    },
  };
  const shopify = { updateMetaobject: jest.fn().mockResolvedValue({}) };
  const credentials = {
    read: () => ({ shop_domain: 'x.myshopify.com', access_token: 't' }),
  } as never;
  const builder = new RelationshipBuilderService(
    credentials,
    prisma as unknown as PrismaService,
    shopify as never,
    {} as never,
    {} as never,
    new FieldMappingFilterService(),
    {} as never,
  );
  const internals = builder as unknown as {
    buildRelationships: (...args: unknown[]) => Promise<void>;
  };
  const fetched: unknown[] = [];
  const built: unknown[] = [];
  const sourceData = {
    load: (...args: unknown[]) => {
      fetched.push(args);
      return Promise.resolve({ source: args[2] });
    },
  } as unknown as SourceDataService;
  internals.buildRelationships = (...args) => {
    built.push(stable(args));
    const resourceId = args[3] as string;
    return options.failing?.some((id) => resourceId.startsWith(id))
      ? Promise.reject(new Error('Shopify down'))
      : Promise.resolve();
  };
  return {
    calls,
    fetched,
    built,
    shopify,
    subject: makeSubject(
      new RelationshipRetryService(
        credentials,
        prisma as unknown as PrismaService,
        shopify as never,
        new FieldMappingFilterService(),
        builder,
        sourceData,
      ),
    ),
  };
};

// What is under test: the retry service (the builder's methods before step 4)
function makeSubject(retry: RelationshipRetryService) {
  return {
    retryAllPending: (tenantId: string) =>
      retry.retryAllPendingRelationships(tenantId, 'shopify'),
    forceRebuild: (
      tenantId: string,
      resourceType?: string,
      clearFirst?: boolean,
    ) =>
      retry.forceRebuildAllRelationships(
        tenantId,
        'shopify',
        resourceType,
        clearFirst,
      ),
  };
}

describe('retryAllPendingRelationships', () => {
  it('retries pending resources and counts each outcome', async () => {
    const run = setup({
      resources: [
        syncResource('a', 'entity', 'metaobject'), // no mapping set: skipped
        syncResource('b', 'node', 'collection'), // no reference fields: complete
        syncResource('c', 'node', 'metaobject'), // completes
        syncResource('d', 'node', 'metaobject'), // stays pending
        syncResource('e', 'node', 'metaobject'), // buildRelationships throws
      ],
      mappingSets: [
        mappingSet('node', 'collection', false),
        mappingSet('node', 'metaobject', true),
      ],
      finalStage: { c: 'complete', d: 'relationships_pending' },
      failing: ['e'],
    });

    const result = await run.subject.retryAllPending(TENANT);

    expect(result).toEqual({
      total: 5,
      succeeded: 2,
      stillPending: 1,
      failed: 1,
    });
    expect({
      calls: run.calls,
      fetched: run.fetched,
      built: run.built,
    }).toMatchSnapshot();
  });

  it('does nothing without pending resources', async () => {
    const run = setup({ resources: [], mappingSets: [], finalStage: {} });
    await expect(run.subject.retryAllPending(TENANT)).resolves.toEqual({
      total: 0,
      succeeded: 0,
      stillPending: 0,
      failed: 0,
    });
    expect(run.calls).toHaveLength(1);
  });
});

describe('forceRebuildAllRelationships', () => {
  it('rebuilds every synced resource, clearing reference fields first when asked', async () => {
    const run = setup({
      resources: [
        syncResource('s1', 'service', 'product', 'complete'), // no mapping sets for type
        syncResource('n1', 'node', 'metaobject', 'complete'), // rebuilt, completes
        syncResource('n2', 'node', 'menu', 'complete'), // no set for its target type
        syncResource('n3', 'node', 'collection', 'created'), // no reference fields
        syncResource('n4', 'node', 'metaobject', 'complete'), // throws
      ],
      mappingSets: [
        mappingSet('node', 'metaobject', true),
        mappingSet('node', 'collection', false),
      ],
      finalStage: { n1: 'complete' },
      failing: ['n4'],
    });

    const result = await run.subject.forceRebuild(TENANT, undefined, true);

    expect(result).toEqual({
      total: 5,
      succeeded: 2,
      stillPending: 0,
      failed: 1,
      skipped: 2,
    });
    expect(run.shopify.updateMetaobject).toHaveBeenCalledWith(
      { shop_domain: 'x.myshopify.com', access_token: 't' },
      'gid://shopify/X/n1',
      { children: '[]' },
    );
    expect({
      calls: run.calls,
      fetched: run.fetched,
      built: run.built,
      cleared: run.shopify.updateMetaobject.mock.calls,
    }).toMatchSnapshot();
  });

  it('filters by resource type', async () => {
    const run = setup({ resources: [], mappingSets: [], finalStage: {} });
    await run.subject.forceRebuild(TENANT, 'node');
    expect(run.calls[0]).toMatchSnapshot();
  });
});
