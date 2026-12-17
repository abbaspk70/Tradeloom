import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import { TemplateCheckService } from './template-check.service';
import { ActiveShopifyConnection } from './active-shopify-connection';
import type { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';

const TENANT = 't1';

const setup = (connection: object | null = { id: 'c1' }) => {
  const prisma = {
    externalConnection: { findFirst: jest.fn().mockResolvedValue(connection) },
    syncResource: {
      findMany: jest.fn().mockResolvedValue([
        {
          resourceType: 'entity',
          resourceId: 'e1',
          targetType: 'metaobject',
          externalId: 'gid://shopify/Metaobject/1',
          externalHandle: 'iphone-15',
        },
        {
          resourceType: 'node',
          resourceId: 'n1',
          targetType: 'collection',
          externalId: 'gid://shopify/Collection/2',
          externalHandle: 'skarmbyte',
        },
      ]),
    },
    entity: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: 'e1', name: 'iPhone 15', entityType: { key: 'phone' } },
        ]),
    },
    node: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: 'n1', name: 'Skärmbyte', nodeType: { key: 'service' } },
        ]),
    },
    service: { findMany: jest.fn().mockResolvedValue([]) },
    syncTargetConfig: {
      findMany: jest.fn().mockResolvedValue([
        {
          resourceType: 'entity',
          resourceTypeKey: 'device',
          targetType: 'metaobject',
          templateSuffix: 'device',
        },
      ]),
    },
  };
  const templateSuffixes = jest.fn().mockResolvedValue(
    new Map([
      ['gid://shopify/Metaobject/1', 'device'],
      ['gid://shopify/Collection/2', null],
    ]),
  );
  const forStore = jest.fn().mockReturnValue({ shop_domain: 'x' });
  const service = new TemplateCheckService(
    prisma as unknown as PrismaService,
    { templateSuffixes } as unknown as ShopifyApiService,
    new ActiveShopifyConnection(
      prisma as unknown as PrismaService,
      { forStore } as unknown as ConnectionCredentialsService,
    ),
  );
  return { service, prisma, templateSuffixes, forStore };
};

describe('TemplateCheckService.report', () => {
  it('compares each synced entry with its type config, scoped to the tenant', async () => {
    const { service, prisma, templateSuffixes, forStore } = setup();

    const result = await service.report(TENANT, 'c1');

    expect(result).toEqual({
      checked: 2,
      notInStore: 0,
      mismatches: [
        {
          resourceType: 'entity',
          resourceId: 'e1',
          name: 'iPhone 15',
          typeKey: 'phone',
          targetType: 'metaobject',
          handle: 'iphone-15',
          expected: null,
          actual: 'device',
        },
      ],
    });
    expect(forStore).toHaveBeenCalled();
    expect(templateSuffixes).toHaveBeenCalledWith({ shop_domain: 'x' }, [
      'gid://shopify/Metaobject/1',
      'gid://shopify/Collection/2',
    ]);
    for (const query of [
      prisma.externalConnection.findFirst,
      prisma.syncResource.findMany,
      prisma.entity.findMany,
      prisma.node.findMany,
      prisma.service.findMany,
      prisma.syncTargetConfig.findMany,
    ]) {
      expect(query).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenantId: TENANT }) as unknown,
        }),
      );
    }
  });

  it("refuses another tenant's connection before reading the store", async () => {
    const { service, templateSuffixes } = setup(null);
    await expect(service.report(TENANT, 'other')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(templateSuffixes).not.toHaveBeenCalled();
  });
});
