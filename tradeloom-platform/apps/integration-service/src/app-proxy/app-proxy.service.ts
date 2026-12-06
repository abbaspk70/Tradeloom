import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { AppProxyRequest, AppProxyTenant } from '@app/shared';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { ShopifyCredentials } from '../providers/shopify/shopify-api.service';
import { normalizeShopDomain } from '../providers/shopify/shop-domain';
import {
  hasValidAppProxySignature,
  isFreshAppProxyRequest,
} from './app-proxy-signature';

/**
 * Storefront requests through a Shopify app proxy (docs/design/trade-in.md, step 4).
 * They carry no login: the tenant is the one whose active Shopify connection has the
 * request's shop domain and whose app secret verifies Shopify's signature.
 */
@Injectable()
export class AppProxyService {
  private readonly logger = new Logger(AppProxyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionCredentials: ConnectionCredentialsService,
  ) {}

  /** The tenant a signed, fresh request belongs to; 401 for anything else. */
  async verify(
    request: AppProxyRequest,
    nowSeconds = Math.floor(Date.now() / 1000),
  ): Promise<AppProxyTenant> {
    const { query } = request;
    const shop = normalizeShopDomain(query.shop);
    if (!shop || !isFreshAppProxyRequest(query, nowSeconds)) {
      return this.refuse('stale_or_no_shop', shop);
    }
    // Across tenants on purpose: the request names only its shop. A connection
    // another tenant saved with the same domain cannot pass without the app's secret
    const connections = await this.prisma.externalConnection.findMany({
      where: {
        provider: 'shopify',
        isActive: true,
        credentials: { path: ['shop_domain'], equals: shop },
      },
      select: { tenantId: true, provider: true, credentials: true },
    });
    for (const connection of connections) {
      const credentials =
        this.connectionCredentials.read<ShopifyCredentials>(connection);
      const secret = credentials.app_proxy_secret || credentials.client_secret;
      if (secret && hasValidAppProxySignature(query, secret)) {
        return { tenantId: connection.tenantId, shop };
      }
    }
    return this.refuse(
      connections.length ? 'bad_signature' : 'no_connection',
      shop,
    );
  }

  private refuse(reason: string, shop: string | null): never {
    this.logger.warn({ event: 'app_proxy_refused', reason, shop });
    throw new UnauthorizedException('Request not signed by Shopify');
  }
}
