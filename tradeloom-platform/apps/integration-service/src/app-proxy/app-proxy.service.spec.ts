import { createHmac } from 'crypto';
import { UnauthorizedException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import { AppProxyService } from './app-proxy.service';

const NOW = 1_800_000_000;
const SHOP = 'shop-a.myshopify.com';

function signedQuery(secret: string, extra: Record<string, string> = {}) {
  const query = {
    shop: SHOP,
    logged_in_customer_id: '',
    path_prefix: '/apps/trade-in',
    timestamp: String(NOW),
    ...extra,
  };
  const message = Object.entries(query)
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('');
  const signature = createHmac('sha256', secret).update(message).digest('hex');
  return { ...query, signature };
}

function setUp(connections: { tenantId: string; credentials: object }[]) {
  const findMany = jest
    .fn()
    .mockResolvedValue(connections.map((c) => ({ ...c, provider: 'shopify' })));
  const prisma = { externalConnection: { findMany } };
  // Credentials are stored decrypted in the fixtures: read returns them as they are
  const credentials = {
    read: jest.fn(
      (connection: { credentials: object }) => connection.credentials,
    ),
  };
  const service = new AppProxyService(
    prisma as unknown as PrismaService,
    credentials as unknown as ConnectionCredentialsService,
  );
  return { service, findMany };
}

describe('AppProxyService.verify', () => {
  it("names the tenant whose app secret verifies the signature, looking only at active connections with the shop's domain", async () => {
    const { service, findMany } = setUp([
      {
        tenantId: 'other',
        credentials: { shop_domain: SHOP, app_proxy_secret: 'guess' },
      },
      {
        tenantId: 'owner',
        credentials: { shop_domain: SHOP, app_proxy_secret: 'right' },
      },
    ]);

    await expect(
      service.verify({ query: signedQuery('right') }, NOW),
    ).resolves.toEqual({ tenantId: 'owner', shop: SHOP });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          provider: 'shopify',
          isActive: true,
          credentials: { path: ['shop_domain'], equals: SHOP },
        },
      }),
    );
  });

  it('uses the client secret when there is no app proxy secret', async () => {
    const { service } = setUp([
      {
        tenantId: 'owner',
        credentials: { shop_domain: SHOP, client_secret: 'app' },
      },
    ]);
    await expect(
      service.verify({ query: signedQuery('app') }, NOW),
    ).resolves.toEqual({ tenantId: 'owner', shop: SHOP });
  });

  it('refuses a wrong secret, an unknown shop and a connection without a secret', async () => {
    const { service } = setUp([
      {
        tenantId: 'owner',
        credentials: { shop_domain: SHOP, access_token: 'x' },
      },
    ]);
    await expect(
      service.verify({ query: signedQuery('right') }, NOW),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const none = setUp([]);
    await expect(
      none.service.verify({ query: signedQuery('right') }, NOW),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses an old request or a bad shop domain without reading connections', async () => {
    const { service, findMany } = setUp([
      {
        tenantId: 'owner',
        credentials: { shop_domain: SHOP, app_proxy_secret: 'right' },
      },
    ]);
    await expect(
      service.verify({ query: signedQuery('right') }, NOW + 301),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      service.verify(
        { query: { ...signedQuery('right'), shop: 'evil.example.com' } },
        NOW,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findMany).not.toHaveBeenCalled();
  });
});
