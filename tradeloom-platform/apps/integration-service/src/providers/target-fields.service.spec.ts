import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import type { ProviderRegistry } from './provider.registry';
import type { ShopifyApiService } from './shopify/shopify-api.service';
import type { ConnectionCredentialsService } from './connection-credentials.service';
import { TargetFieldsService } from './target-fields.service';

// The registry loads every adapter (jsdom among them); only its fixed fields are used here
jest.mock('./provider.registry', () => ({ ProviderRegistry: class {} }));

const TENANT = 'tenant-1';
const handle = { key: 'handle', label: 'Handle', type: 'string' as const };

function setup(
  sets: {
    resourceType: string;
    targetType: string;
    targetSubtype: string | null;
  }[],
) {
  const prisma = {
    externalConnection: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 'c1', tenantId: TENANT, provider: 'shopify' }),
    },
    mappingSet: { findMany: jest.fn().mockResolvedValue(sets) },
  };
  const registry = {
    getFieldsForTargetType: jest.fn().mockReturnValue([handle]),
  };
  const shopify = {
    getMetaobjectFieldDefinitions: jest.fn().mockResolvedValue([
      {
        key: 'fields.price_from',
        label: 'Price from',
        type: 'number',
        providerType: 'number_decimal',
      },
      {
        key: 'fields.repairs',
        label: 'Repairs',
        type: 'string',
        providerType: 'list.metaobject_reference',
        referencedDefinitionId: 'gid://shopify/MetaobjectDefinition/9',
      },
    ]),
    getMetaobjectDefinitionTypes: jest
      .fn()
      .mockResolvedValue(
        new Map([['gid://shopify/MetaobjectDefinition/9', 'repairs']]),
      ),
  };
  const credentials = {
    forStore: jest.fn().mockReturnValue({ shop_domain: 'x.myshopify.com' }),
  };
  const service = new TargetFieldsService(
    prisma as unknown as PrismaService,
    registry as unknown as ProviderRegistry,
    shopify as unknown as ShopifyApiService,
    credentials as unknown as ConnectionCredentialsService,
  );
  return { service, prisma };
}

describe('TargetFieldsService.forSubtype', () => {
  it('adds fitting transformers and suggestions; a metaobject reference resolves through the mapping sets', async () => {
    const { service } = setup([
      {
        resourceType: 'service',
        targetType: 'metaobject',
        targetSubtype: 'repairs',
      },
    ]);
    const fields = await service.forSubtype(
      TENANT,
      'c1',
      'metaobject',
      'category',
    );
    expect(fields[0]).toEqual(handle);
    expect(fields[1]).toMatchObject({
      providerType: 'number_decimal',
      suggestion: { transformer: 'number' },
    });
    expect(fields[2]).toEqual({
      key: 'fields.repairs',
      label: 'Repairs',
      type: 'string',
      providerType: 'list.metaobject_reference',
      transformers: ['shopify_reference_gid'],
      suggestion: {
        transformer: 'shopify_reference_gid',
        config: { resourceType: 'service', targetType: 'metaobject' },
      },
    });
  });

  it('no suggestion when no mapping set syncs to the referenced definition', async () => {
    const { service } = setup([]);
    const fields = await service.forSubtype(
      TENANT,
      'c1',
      'metaobject',
      'category',
    );
    expect(fields[2].suggestion).toBeUndefined();
  });

  it("refuses another tenant's connection", async () => {
    const { service, prisma } = setup([]);
    prisma.externalConnection.findFirst.mockResolvedValue(null);
    await expect(
      service.forSubtype(TENANT, 'c2', 'metaobject', 'category'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.externalConnection.findFirst).toHaveBeenCalledWith({
      where: { id: 'c2', tenantId: TENANT },
    });
  });
});
