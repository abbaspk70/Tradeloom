import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import { ThemeTemplatesService } from './theme-templates.service';
import { ActiveShopifyConnection } from './active-shopify-connection';
import type { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';

const TENANT = 't1';

const setup = (
  publishedThemeTemplates: jest.Mock,
  connection: object | null = { id: 'c1' },
) => {
  const prisma = {
    externalConnection: { findFirst: jest.fn().mockResolvedValue(connection) },
    mappingSet: {
      findMany: jest.fn().mockResolvedValue([
        { resourceType: 'entity', targetSubtype: 'entities' },
        { resourceType: 'node', targetSubtype: 'category' },
      ]),
    },
  };
  const service = new ThemeTemplatesService(
    prisma as unknown as PrismaService,
    { publishedThemeTemplates } as unknown as ShopifyApiService,
    new ActiveShopifyConnection(
      prisma as unknown as PrismaService,
      {
        forStore: () => ({ shop_domain: 'x' }),
      } as unknown as ConnectionCredentialsService,
    ),
  );
  return { service, prisma };
};

const metaobjectTypes = [
  { resourceType: 'entity', metaobjectType: 'entities' },
  { resourceType: 'node', metaobjectType: 'category' },
];

describe('ThemeTemplatesService.list', () => {
  it("lists the published theme's templates and the tenant's metaobject types", async () => {
    const { service, prisma } = setup(
      jest.fn().mockResolvedValue({
        themeName: 'Dawn',
        filenames: [
          'templates/metaobject/entities.device.json',
          'templates/product.json',
        ],
      }),
    );
    expect(await service.list(TENANT, 'c1')).toEqual({
      themeName: 'Dawn',
      templates: [
        {
          filename: 'templates/metaobject/entities.device.json',
          targetType: 'metaobject',
          metaobjectType: 'entities',
          suffix: 'device',
        },
      ],
      metaobjectTypes,
      unavailableReason: null,
    });
    expect(prisma.mappingSet.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: TENANT }) as unknown,
      }),
    );
  });

  it('says the app lacks read_themes instead of failing', async () => {
    const { service } = setup(
      jest
        .fn()
        .mockRejectedValue(
          new Error(
            'Shopify GraphQL error: Access denied for themes field. Required access: `read_themes` access scope.',
          ),
        ),
    );
    expect(await service.list(TENANT, 'c1')).toEqual({
      themeName: null,
      templates: [],
      metaobjectTypes,
      unavailableReason: 'The Shopify app has no read_themes permission',
    });
  });

  it('says when the shop has no published theme', async () => {
    const { service } = setup(jest.fn().mockResolvedValue(null));
    expect((await service.list(TENANT, 'c1')).unavailableReason).toBe(
      'The shop has no published theme',
    );
  });

  it("refuses another tenant's connection before reading the theme", async () => {
    const read = jest.fn();
    const { service } = setup(read, null);
    await expect(service.list(TENANT, 'other')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(read).not.toHaveBeenCalled();
  });
});
