import { BadRequestException } from '@nestjs/common';
import { PrismaService, UpdateExternalConnectionSchema } from '@app/shared';
import { ExternalConnection } from '@prisma/client';
import type { ProviderRegistry } from '../providers/provider.registry';
import { SHOPIFY_CREDENTIAL_SCHEMA } from '../providers/shopify/shopify.constants';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import { randomBytes } from 'crypto';
import { ExternalConnectionService } from './external-connection.service';

// The service imports ProviderRegistry for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const stored = (
  credentials: Record<string, unknown>,
  provider = 'shopify',
): ExternalConnection =>
  ({
    id: 'c1',
    tenantId: 't1',
    provider,
    name: 'Store',
    credentials,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as unknown as ExternalConnection;

describe('ExternalConnectionService', () => {
  const shopify = {
    shop_domain: 'x.myshopify.com',
    access_token: 'shpat_secret',
    sales_channel_ids: ['gid://shopify/Publication/1'],
  };
  let prisma: {
    externalConnection: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
  };
  let service: ExternalConnectionService;
  let credentials: ConnectionCredentialsService;
  const lastUpdateData = () =>
    (
      prisma.externalConnection.update.mock.calls as Array<
        [{ data: Record<string, unknown> }]
      >
    )[0][0].data;

  beforeEach(() => {
    prisma = {
      externalConnection: {
        findFirst: jest.fn().mockResolvedValue(stored(shopify)),
        findMany: jest
          .fn()
          .mockResolvedValue([
            stored(shopify),
            stored({ api_key: 'k' }, 'unknown'),
          ]),
        update: jest.fn(({ data }: { data: { credentials?: unknown } }) =>
          Promise.resolve(
            stored((data.credentials ?? shopify) as Record<string, unknown>),
          ),
        ),
      },
    };
    // Real Shopify credential schema; other providers unknown
    const registry = {
      getCredentialSchema: (provider: string) =>
        provider === 'shopify' ? SHOPIFY_CREDENTIAL_SCHEMA : null,
    } as unknown as ProviderRegistry;
    process.env.DATA_ENCRYPTION_KEYS = `test:${randomBytes(32).toString('base64')}`;
    process.env.DATA_ENCRYPTION_ACTIVE_KEY = 'test';
    credentials = new ConnectionCredentialsService(registry);
    service = new ExternalConnectionService(
      prisma as unknown as PrismaService,
      registry,
      credentials,
    );
  });

  it('never returns secret credential fields', async () => {
    const [shop, unknown] = await service.findAll('t1');
    expect(shop.credentials).toEqual({
      shop_domain: 'x.myshopify.com',
      sales_channel_ids: ['gid://shopify/Publication/1'],
    });
    expect(unknown.credentials).toEqual({}); // no schema → expose nothing
    expect((await service.findOne('t1', 'c1')).credentials).not.toHaveProperty(
      'access_token',
    );
  });

  it('keeps stored secrets and settings when the form leaves fields blank', async () => {
    await service.update(
      't1',
      'c1',
      UpdateExternalConnectionSchema.parse({
        credentials: { shop_domain: 'new.myshopify.com', access_token: '' },
      }),
    );

    const saved = lastUpdateData().credentials as Record<string, unknown>;
    expect(saved.access_token).toMatch(/^enc:v1:/); // stored encrypted
    expect(
      credentials.read({
        tenantId: 't1',
        provider: 'shopify',
        credentials: saved as never,
      }),
    ).toEqual({
      shop_domain: 'new.myshopify.com',
      access_token: 'shpat_secret',
      sales_channel_ids: ['gid://shopify/Publication/1'],
    });
  });

  it('replaces a secret when a new value is provided', async () => {
    await service.update(
      't1',
      'c1',
      UpdateExternalConnectionSchema.parse({
        credentials: { access_token: 'shpat_new' },
      }),
    );
    const data = lastUpdateData();
    const saved = data.credentials as Record<string, unknown>;
    expect(saved.access_token).not.toBe('shpat_new');
    expect(
      credentials.read<{ access_token: string }>({
        tenantId: 't1',
        provider: 'shopify',
        credentials: saved as never,
      }).access_token,
    ).toBe('shpat_new');
  });

  it('does not touch credentials when none are sent', async () => {
    await service.update(
      't1',
      'c1',
      UpdateExternalConnectionSchema.parse({ isActive: false }),
    );
    const data = lastUpdateData();
    expect(data).not.toHaveProperty('credentials');
  });

  it('refuses a shop domain that is not a Shopify store', async () => {
    await expect(
      service.update(
        't1',
        'c1',
        UpdateExternalConnectionSchema.parse({
          credentials: { shop_domain: 'internal-service.local' },
        }),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.externalConnection.update).not.toHaveBeenCalled();
  });

  it('stores the shop domain normalised', async () => {
    await service.update(
      't1',
      'c1',
      UpdateExternalConnectionSchema.parse({
        credentials: { shop_domain: 'https://New-Store.myshopify.com/' },
      }),
    );
    const sealed = lastUpdateData().credentials as Record<string, unknown>;
    expect(sealed.shop_domain).toBe('new-store.myshopify.com');
  });

  it('accepts a Dev Dashboard app by client ID and secret, secret encrypted', async () => {
    prisma.externalConnection.findFirst.mockResolvedValue(
      stored({ shop_domain: 'x.myshopify.com' }),
    );
    await service.update(
      't1',
      'c1',
      UpdateExternalConnectionSchema.parse({
        credentials: { client_id: 'abc', client_secret: 'shpss_secret' },
      }),
    );
    const saved = lastUpdateData().credentials as Record<string, unknown>;
    expect(saved.client_id).toBe('abc');
    expect(saved.client_secret).toMatch(/^enc:v1:/);
    const [shop] = await service.findAll('t1');
    expect(shop.credentials).not.toHaveProperty('client_secret');
  });

  it('refuses a connection with nothing to sign in with', async () => {
    prisma.externalConnection.findFirst.mockResolvedValue(
      stored({ shop_domain: 'x.myshopify.com' }),
    );
    await expect(
      service.update(
        't1',
        'c1',
        UpdateExternalConnectionSchema.parse({
          credentials: { client_id: 'abc' },
        }),
      ),
    ).rejects.toThrow(
      'Fill in an access token, or a client ID and client secret',
    );
    expect(prisma.externalConnection.update).not.toHaveBeenCalled();
  });
});
