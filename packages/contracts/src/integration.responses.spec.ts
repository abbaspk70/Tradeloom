import {
  CollectionRuleSetTemplateResponseSchema,
  ExternalConnectionResponseSchema,
  SyncResourceResponseSchema,
} from './integration.responses';

// Responses arrive as JSON, so build them the way the gateway sends them.
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
const created = new Date('2026-10-01T10:00:00Z');

describe('integration responses', () => {
  const connection = {
    id: 'c1',
    provider: 'shopify',
    name: 'Store',
    credentials: { shop_domain: 'x.myshopify.com' },
    isActive: true,
    createdAt: created,
    updatedAt: created,
    tenantId: 't1',
  };

  it('accepts a connection with its public credentials', () => {
    expect(
      ExternalConnectionResponseSchema.safeParse(asJson(connection)).error,
    ).toBeUndefined();
  });

  it('rejects a provider the API does not accept on write', () => {
    expect(
      ExternalConnectionResponseSchema.safeParse(
        asJson({ ...connection, provider: 'magento' }),
      ).success,
    ).toBe(false);
  });

  it('rejects an unknown sync status', () => {
    const syncResource = {
      id: 'sr1',
      provider: 'shopify',
      resourceType: 'node',
      resourceId: 'n1',
      targetType: 'metaobject',
      externalId: null,
      externalHandle: null,
      syncStatus: 'done',
      syncHash: null,
      lastSyncedAt: null,
      errorMessage: null,
      creationSyncedAt: null,
      relationshipsSyncedAt: null,
      syncStage: null,
      pendingRelationships: null,
      relationshipErrors: null,
      createdAt: created,
      updatedAt: created,
      tenantId: 't1',
    };
    expect(
      SyncResourceResponseSchema.safeParse(asJson(syncResource)).success,
    ).toBe(false);
    expect(
      SyncResourceResponseSchema.safeParse(
        asJson({ ...syncResource, syncStatus: 'synced' }),
      ).error,
    ).toBeUndefined();
  });

  it('checks stored collection rules against the accepted rule shape', () => {
    const template = {
      id: 'r1',
      provider: 'shopify',
      resourceType: 'node',
      resourceTypeKey: 'brand',
      matchPolicy: 'all',
      rules: [
        {
          column: 'TAG',
          relation: 'EQUALS',
          value: { source: 'domain', resource: 'node', field: 'slug' },
        },
      ],
      isActive: true,
      createdAt: created,
      updatedAt: created,
      tenantId: 't1',
    };
    expect(
      CollectionRuleSetTemplateResponseSchema.safeParse(asJson(template)).error,
    ).toBeUndefined();
    expect(
      CollectionRuleSetTemplateResponseSchema.safeParse(
        asJson({ ...template, rules: [{ column: 'TAG' }] }),
      ).success,
    ).toBe(false);
  });
});
