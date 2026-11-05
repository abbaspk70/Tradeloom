import { Logger } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import { CollectionRuleResolverService } from './collection-rule-resolver.service';

describe('CollectionRuleResolverService', () => {
  let override: jest.Mock;
  let template: jest.Mock;
  let service: CollectionRuleResolverService;

  const resolve = (sourceData: Record<string, unknown> = {}) =>
    service.getResolvedRules(
      'tenant-1',
      'shopify',
      'sr-1',
      'entity',
      'device',
      sourceData,
    );

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    override = jest.fn().mockResolvedValue(null);
    template = jest.fn().mockResolvedValue(null);
    const prisma = {
      collectionRuleOverride: { findUnique: override },
      collectionRuleSetTemplate: { findUnique: template },
    } as unknown as PrismaService;
    service = new CollectionRuleResolverService(prisma);
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns null when there is no override and no active template', async () => {
    await expect(resolve()).resolves.toBeNull();

    template.mockResolvedValue({
      isActive: false,
      rules: [],
      matchPolicy: 'all',
    });
    await expect(resolve()).resolves.toBeNull();
  });

  it('scopes lookups to tenant, provider and resource', async () => {
    await resolve();

    expect(override).toHaveBeenCalledWith({
      where: {
        tenantId_provider_syncResourceId: {
          tenantId: 'tenant-1',
          provider: 'shopify',
          syncResourceId: 'sr-1',
        },
      },
    });
    expect(template).toHaveBeenCalledWith({
      where: {
        tenantId_provider_resourceType_resourceTypeKey: {
          tenantId: 'tenant-1',
          provider: 'shopify',
          resourceType: 'entity',
          resourceTypeKey: 'device',
        },
      },
    });
  });

  describe('templates', () => {
    it('resolves domain and static values and uppercases for Shopify', async () => {
      template.mockResolvedValue({
        isActive: true,
        matchPolicy: 'any',
        rules: [
          {
            column: 'tag',
            relation: 'equals',
            value: {
              source: 'domain',
              resource: 'entity',
              field: 'parent.slug',
              template: 'brand:{value}',
            },
          },
          {
            column: 'title',
            relation: 'contains',
            value: {
              source: 'static',
              resource: 'entity',
              field: '',
              template: 'Repair',
            },
          },
          {
            column: 'product_type',
            relation: 'equals',
            value: { source: 'domain', resource: 'entity', field: 'slug' },
          },
        ],
      });

      await expect(
        resolve({ slug: 'iphone-15', parent: { slug: 'apple' } }),
      ).resolves.toEqual({
        appliedDisjunctively: true,
        rules: [
          { column: 'TAG', relation: 'EQUALS', condition: 'brand:apple' },
          { column: 'TITLE', relation: 'CONTAINS', condition: 'Repair' },
          { column: 'TYPE', relation: 'EQUALS', condition: 'iphone-15' },
        ],
      });
    });

    it('drops rules whose value cannot be resolved', async () => {
      template.mockResolvedValue({
        isActive: true,
        matchPolicy: 'all',
        rules: [
          {
            column: 'tag',
            relation: 'equals',
            value: {
              source: 'domain',
              resource: 'entity',
              field: 'parent.slug',
            },
          },
        ],
      });

      await expect(resolve({ parent: null })).resolves.toEqual({
        appliedDisjunctively: false,
        rules: [],
      });
    });

    it('drops column/relation combinations Shopify does not support', async () => {
      template.mockResolvedValue({
        isActive: true,
        matchPolicy: 'all',
        rules: [
          {
            column: 'tag',
            relation: 'contains',
            value: {
              source: 'static',
              resource: 'entity',
              field: '',
              template: 'x',
            },
          },
          {
            column: 'some_future_column',
            relation: 'contains',
            value: {
              source: 'static',
              resource: 'entity',
              field: '',
              template: 'y',
            },
          },
        ],
      });

      const result = await resolve();
      expect(result?.rules).toEqual([
        { column: 'SOME_FUTURE_COLUMN', relation: 'CONTAINS', condition: 'y' },
      ]);
    });
  });

  describe('overrides', () => {
    it('take precedence over the template', async () => {
      override.mockResolvedValue({
        isActive: true,
        matchPolicy: 'any',
        rules: [
          { column: 'product_type', relation: 'equals', condition: 'Phones' },
        ],
      });

      await expect(resolve()).resolves.toEqual({
        appliedDisjunctively: true,
        rules: [{ column: 'TYPE', relation: 'EQUALS', condition: 'Phones' }],
      });
      expect(template).not.toHaveBeenCalled();
    });

    it("fall back to the template's match policy when they have none", async () => {
      override.mockResolvedValue({
        isActive: true,
        matchPolicy: null,
        rules: [{ column: 'tag', relation: 'equals', condition: 'x' }],
      });
      template.mockResolvedValue({
        isActive: true,
        matchPolicy: 'any',
        rules: [],
      });

      await expect(resolve()).resolves.toMatchObject({
        appliedDisjunctively: true,
      });
    });

    it('are ignored when inactive', async () => {
      override.mockResolvedValue({
        isActive: false,
        matchPolicy: 'any',
        rules: [],
      });

      await expect(resolve()).resolves.toBeNull();
      expect(template).toHaveBeenCalled();
    });
  });

  describe('nodeGetsCollection', () => {
    const rules = [{ column: 'TAG', relation: 'EQUALS', condition: 'x' }];
    const withNode = (node: unknown) => {
      const findFirst = jest.fn().mockResolvedValue(node);
      const prisma = {
        node: { findFirst },
        collectionRuleSetTemplate: { findUnique: template },
      } as unknown as PrismaService;
      return { findFirst, resolver: new CollectionRuleResolverService(prisma) };
    };

    it('is true for a node whose type has an active template with rules', async () => {
      template.mockResolvedValue({ isActive: true, rules });
      const { resolver, findFirst } = withNode({
        nodeType: { key: 'product' },
      });
      await expect(
        resolver.nodeGetsCollection('tenant-1', 'shopify', 'n1'),
      ).resolves.toBe(true);
      expect(findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'n1', tenantId: 'tenant-1' } }),
      );
    });

    it('is false without a template, for an inactive one, without a type or in another tenant', async () => {
      template.mockResolvedValue(null);
      await expect(
        withNode({ nodeType: { key: 'service' } }).resolver.nodeGetsCollection(
          'tenant-1',
          'shopify',
          'n1',
        ),
      ).resolves.toBe(false);
      template.mockResolvedValue({ isActive: false, rules });
      await expect(
        withNode({ nodeType: { key: 'product' } }).resolver.nodeGetsCollection(
          'tenant-1',
          'shopify',
          'n1',
        ),
      ).resolves.toBe(false);
      await expect(
        withNode({ nodeType: null }).resolver.nodeGetsCollection(
          'tenant-1',
          'shopify',
          'n1',
        ),
      ).resolves.toBe(false);
      await expect(
        withNode(null).resolver.nodeGetsCollection('tenant-1', 'shopify', 'n1'),
      ).resolves.toBe(false);
    });
  });
});
