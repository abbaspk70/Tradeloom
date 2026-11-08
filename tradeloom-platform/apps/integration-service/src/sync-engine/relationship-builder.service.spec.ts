import { Prisma } from '@prisma/client';
import type { PrismaService } from '@app/shared';
import { RelationshipBuilderService } from './relationship-builder.service';
import { FieldMappingFilterService } from './field-mapping-filter.service';
import type { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import type { SyncResourceService } from '../sync-resources/sync-resource.service';
import type { ProviderRegistry } from '../providers/provider.registry';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { SourceDataService } from '../source-data/source-data.service';

const TENANT = 't1';
const CREDENTIALS = { shop_domain: 'x.myshopify.com', access_token: 't' };
const GID = 'gid://shopify/Metaobject/1';

const ref = (
  internalField: string,
  externalField: string,
  targetType = 'metaobject',
) => ({
  id: `fm-${externalField}`,
  internalField,
  externalField,
  transformer: 'shopify_reference_gid',
  config: { resourceType: 'node', targetType },
  enabled: true,
});
const plain = {
  id: 'fm-name',
  internalField: 'name',
  externalField: 'fields.title',
  transformer: 'string',
  config: undefined,
  enabled: true,
};

// Typed matchers: eslint rejects the `any` jest's helpers return
const ANY_DATE = expect.any(Date) as unknown as Date;
const STAGE2_COMPLETE = expect.objectContaining({
  currentStage: 'complete',
  stage2Status: 'completed',
}) as unknown as object;

type ReferenceFields = Parameters<
  RelationshipBuilderService['buildRelationships']
>[6];

const PENDING = 'node n9 has not been synced yet to metaobject';

function setup() {
  const prisma = {
    syncResource: {
      update: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
    },
    bulkSyncOperation: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    externalConnection: {
      findFirst: jest.fn().mockResolvedValue({ id: 'c1' }),
    },
    mappingSet: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const shopify = {
    updateMetaobject: jest.fn().mockResolvedValue({}),
    updateCollection: jest.fn().mockResolvedValue({}),
  };
  const syncResources = {
    findByResource: jest.fn().mockResolvedValue({ id: 'sr1', externalId: GID }),
  };
  const registry = {
    transformRecordAsync: jest
      .fn()
      .mockResolvedValue({ data: {}, errors: [] as string[] }),
  };
  const sourceData = {
    load: jest.fn((_t: string, _type: string, id: string) =>
      Promise.resolve({ id }),
    ),
  };
  const builder = new RelationshipBuilderService(
    { read: () => CREDENTIALS } as unknown as ConnectionCredentialsService,
    prisma as unknown as PrismaService,
    shopify as unknown as ShopifyApiService,
    syncResources as unknown as SyncResourceService,
    registry as unknown as ProviderRegistry,
    new FieldMappingFilterService(),
    sourceData as unknown as SourceDataService,
  );
  const transformed = (data: Record<string, unknown>, errors: string[] = []) =>
    registry.transformRecordAsync.mockResolvedValue({ data, errors });
  const build = (
    targetType: string,
    fields: ReferenceFields = [ref('children[].id', 'fields.children')],
  ) =>
    builder.buildRelationships(
      TENANT,
      'shopify',
      'node',
      'n1',
      targetType,
      CREDENTIALS,
      fields,
      { id: 'n1' },
    );
  const lastStatus = () =>
    (prisma.syncResource.update.mock.calls.at(-1) as [{ data: unknown }])[0];
  return {
    prisma,
    shopify,
    syncResources,
    registry,
    sourceData,
    builder,
    transformed,
    build,
    lastStatus,
  };
}

describe('RelationshipBuilderService.buildRelationships', () => {
  it('refuses a resource that Stage 1 did not create', async () => {
    const run = setup();
    run.syncResources.findByResource.mockResolvedValue({
      id: 'sr1',
      externalId: null,
    });
    await expect(run.build('metaobject')).rejects.toThrow(
      'not synced in Stage 1',
    );
    expect(run.syncResources.findByResource).toHaveBeenCalledWith(
      TENANT,
      'shopify',
      'node',
      'n1',
      'metaobject',
    );
    expect(run.prisma.syncResource.update).not.toHaveBeenCalled();
  });

  it('completes a resource without reference fields without calling Shopify', async () => {
    const run = setup();
    await run.build('metaobject', []);
    expect(run.registry.transformRecordAsync).not.toHaveBeenCalled();
    expect(run.lastStatus()).toEqual({
      where: { id: 'sr1' },
      data: { relationshipsSyncedAt: ANY_DATE, syncStage: 'complete' },
    });
  });

  it('writes a metaobject’s references, without collection metafields, and completes it', async () => {
    const run = setup();
    run.transformed({
      fields: { children: ['gid://a', 'gid://b'], parent_category: '' },
      metafields: { custom: { x: 'gid://c' } },
    });
    await run.build('metaobject');

    expect(run.registry.transformRecordAsync).toHaveBeenCalledWith(
      'shopify',
      { id: 'n1' },
      [ref('children[].id', 'fields.children')],
      TENANT,
      CREDENTIALS,
    );
    // An empty value next to a filled one is sent, so Shopify clears it
    expect(run.shopify.updateMetaobject).toHaveBeenCalledWith(
      CREDENTIALS,
      GID,
      {
        fields: { children: ['gid://a', 'gid://b'], parent_category: '' },
      },
    );
    expect(run.lastStatus()).toEqual({
      where: { id: 'sr1' },
      data: {
        relationshipsSyncedAt: ANY_DATE,
        syncStage: 'complete',
        relationshipErrors: Prisma.JsonNull,
      },
    });
  });

  it('keeps a resource pending while a referenced record has no Shopify object yet', async () => {
    const run = setup();
    run.transformed({ fields: { children: ['gid://a'] } }, [PENDING]);
    await run.build('metaobject');
    // The references found are written now; the retry adds the rest
    expect(run.shopify.updateMetaobject).toHaveBeenCalled();
    expect(run.lastStatus()).toEqual({
      where: { id: 'sr1' },
      data: {
        relationshipErrors: [PENDING],
        syncStage: 'relationships_pending',
      },
    });
  });

  it('completes with the errors stored when none of them is a pending reference', async () => {
    const run = setup();
    run.transformed({ fields: { children: ['gid://a'] } }, [
      'children: bad config',
    ]);
    await run.build('metaobject');
    expect(run.lastStatus()).toMatchObject({
      data: {
        syncStage: 'complete',
        relationshipErrors: ['children: bad config'],
      },
    });
  });

  it('names the fields it tried when Shopify rejects the update, and leaves the resource pending', async () => {
    const run = setup();
    run.transformed({
      fields: { children: ['gid://a'] },
      related: ['gid://b'],
    });
    run.shopify.updateMetaobject.mockRejectedValue(
      new Error('Field not found'),
    );
    await expect(run.build('metaobject')).rejects.toThrow(
      'Field not found. Fields attempted: [fields, related].',
    );
    expect(run.lastStatus()).toEqual({
      where: { id: 'sr1' },
      data: {
        relationshipErrors: [
          expect.stringContaining(
            'Field not found. Fields attempted',
          ) as unknown as string,
        ],
        syncStage: 'relationships_pending',
      },
    });
  });

  it('sends references that became empty, so Shopify clears the old links', async () => {
    const run = setup();
    run.transformed({ fields: { children: [], parent_category: '' } });
    await run.build('metaobject');
    expect(run.shopify.updateMetaobject).toHaveBeenCalledWith(
      CREDENTIALS,
      GID,
      {
        fields: { children: [], parent_category: '' },
      },
    );
    expect(run.lastStatus()).toMatchObject({ data: { syncStage: 'complete' } });
  });

  it('calls Shopify only when the transform produced something', async () => {
    const run = setup();
    run.transformed({}, ['children: bad config']);
    await run.build('metaobject');
    expect(run.shopify.updateMetaobject).not.toHaveBeenCalled();
  });

  it('writes a collection’s references as typed metafields', async () => {
    const run = setup();
    const fields = [
      ref('id', 'metafields.custom.category_metaobject_gid', 'metaobject'),
      ref(
        'relatedNodes[].id',
        'metafields.custom.related_collections',
        'collection',
      ),
      ref('x', 'metafields.custom.product', 'product'),
      {
        ...plain,
        internalField: 'tags',
        externalField: 'metafields.custom.tags',
      },
    ];
    run.transformed({
      metafields: {
        custom: {
          category_metaobject_gid: 'gid://shopify/Metaobject/9',
          related_collections: [
            'gid://shopify/Collection/1',
            'gid://shopify/Collection/2',
          ],
          product: 'gid://shopify/Product/3',
          tags: ['a', 'b'],
          missing: '',
          unset: null,
        },
        broken: 'not an object',
      },
    });
    await run.build('collection', fields);

    expect(run.shopify.updateCollection).toHaveBeenCalledWith(
      CREDENTIALS,
      GID,
      {
        metafields: [
          {
            namespace: 'custom',
            key: 'category_metaobject_gid',
            type: 'metaobject_reference',
            value: 'gid://shopify/Metaobject/9',
          },
          {
            namespace: 'custom',
            key: 'related_collections',
            type: 'list.collection_reference',
            value:
              '["gid://shopify/Collection/1","gid://shopify/Collection/2"]',
          },
          {
            namespace: 'custom',
            key: 'product',
            type: 'product_reference',
            value: 'gid://shopify/Product/3',
          },
          {
            namespace: 'custom',
            key: 'tags',
            type: 'list.single_line_text_field',
            value: '["a","b"]',
          },
        ],
      },
    );
    expect(run.shopify.updateMetaobject).not.toHaveBeenCalled();
  });

  it('writes nothing for a product target (no product mapping set has references today)', async () => {
    const run = setup();
    run.transformed({ fields: { related: ['gid://a'] } });
    await run.build('product');
    expect(run.shopify.updateMetaobject).not.toHaveBeenCalled();
    expect(run.shopify.updateCollection).not.toHaveBeenCalled();
    expect(run.lastStatus()).toMatchObject({ data: { syncStage: 'complete' } });
  });
});

describe('RelationshipBuilderService.buildBulkRelationships', () => {
  const operation = {
    id: 'op1',
    tenantId: TENANT,
    provider: 'shopify',
    resourceType: 'node',
  };
  const mappingSet = (targetType: string, fieldMappings: object[]) => ({
    targetType,
    fieldMappings: fieldMappings.map((fm) => ({ ...fm, config: null })),
  });
  const resource = (id: string, targetType: string) => ({
    id: `sr-${id}`,
    resourceId: id,
    targetType,
  });

  it('fails for an unknown operation or a tenant without an active connection', async () => {
    const run = setup();
    run.prisma.bulkSyncOperation.findUnique.mockResolvedValue(null);
    await expect(run.builder.buildBulkRelationships('op1')).rejects.toThrow(
      'Bulk sync operation op1 not found',
    );
    run.prisma.bulkSyncOperation.findUnique.mockResolvedValue(operation);
    run.prisma.externalConnection.findFirst.mockResolvedValue(null);
    await expect(run.builder.buildBulkRelationships('op1')).rejects.toThrow(
      'No active connection',
    );
    expect(run.prisma.externalConnection.findFirst).toHaveBeenCalledWith({
      where: { tenantId: TENANT, provider: 'shopify', isActive: true },
    });
  });

  it('completes Stage 2 at once when no mapping set has reference fields', async () => {
    const run = setup();
    run.prisma.bulkSyncOperation.findUnique.mockResolvedValue(operation);
    run.prisma.mappingSet.findMany.mockResolvedValue([
      mappingSet('metaobject', [plain]),
    ]);
    await run.builder.buildBulkRelationships('op1');
    expect(run.prisma.syncResource.findMany).not.toHaveBeenCalled();
    expect(run.prisma.bulkSyncOperation.update).toHaveBeenCalledWith({
      where: { id: 'op1' },
      data: STAGE2_COMPLETE,
    });
  });

  it('builds each Stage 1 resource with its own target type’s references and counts progress', async () => {
    const run = setup();
    run.prisma.bulkSyncOperation.findUnique.mockResolvedValue(operation);
    const childRef = ref('children[].id', 'fields.children');
    run.prisma.mappingSet.findMany.mockResolvedValue([
      mappingSet('metaobject', [plain, childRef]),
      mappingSet('collection', [plain]),
    ]);
    run.prisma.syncResource.findMany.mockResolvedValue([
      resource('a', 'metaobject'),
      resource('b', 'collection'),
      resource('c', 'metaobject'),
      resource('d', 'metaobject'),
    ]);
    const build = jest
      .spyOn(run.builder, 'buildRelationships')
      .mockImplementation((_t, _p, _r, resourceId) =>
        resourceId === 'c'
          ? Promise.reject(new Error('Shopify down'))
          : Promise.resolve(),
      );

    await run.builder.buildBulkRelationships('op1');

    // Only this tenant's resources of the operation's type that finished Stage 1
    expect(run.prisma.syncResource.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        provider: 'shopify',
        resourceType: 'node',
        syncStage: 'created',
        syncStatus: { notIn: ['deleted', 'unsyncing', 'delete_failed'] },
        externalId: { not: null },
      },
    });
    expect(build.mock.calls.map((call) => [call[3], call[4], call[6]])).toEqual(
      [
        ['a', 'metaobject', [{ ...childRef, config: undefined }]],
        ['c', 'metaobject', [{ ...childRef, config: undefined }]],
        ['d', 'metaobject', [{ ...childRef, config: undefined }]],
      ],
    );
    expect(run.sourceData.load).toHaveBeenCalledWith(TENANT, 'node', 'a');
    // The collection has no references: complete without a build
    expect(run.prisma.syncResource.update).toHaveBeenCalledWith({
      where: { id: 'sr-b' },
      data: {
        relationshipsSyncedAt: ANY_DATE,
        syncStage: 'complete',
        relationshipErrors: Prisma.JsonNull,
      },
    });
    // a, b and d count; c failed, the others still ran
    const increments = run.prisma.bulkSyncOperation.update.mock.calls.filter(
      ([args]) => 'stage2Completed' in (args as { data: object }).data,
    );
    expect(increments).toHaveLength(3);
    expect(run.prisma.bulkSyncOperation.update).toHaveBeenLastCalledWith({
      where: { id: 'op1' },
      data: STAGE2_COMPLETE,
    });
  });
});
