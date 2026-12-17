import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { ShopifyCredentials } from '../providers/shopify/shopify-api.service';

/** The tenant's active Shopify connection, for operations on the store itself. */
@Injectable()
export class ActiveShopifyConnection {
  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionCredentials: ConnectionCredentialsService,
  ) {}

  /** Its credentials, decrypted; a 404 when the tenant has none. */
  async credentials(tenantId: string): Promise<ShopifyCredentials> {
    const connection = await this.prisma.externalConnection.findFirst({
      where: { tenantId, provider: 'shopify', isActive: true },
    });
    if (!connection) {
      throw new NotFoundException('No active Shopify connection found');
    }
    return this.connectionCredentials.read<ShopifyCredentials>(connection);
  }

  /**
   * The credentials of one of the tenant's Shopify connections, for a screen action
   * on the store: a 404 when the tenant has no such connection, a 409 when it is
   * switched off (`forStore`).
   */
  async forConnection(
    tenantId: string,
    connectionId: string,
  ): Promise<ShopifyCredentials> {
    const connection = await this.prisma.externalConnection.findFirst({
      where: { id: connectionId, tenantId, provider: 'shopify' },
    });
    if (!connection) {
      throw new NotFoundException(
        `Shopify connection ${connectionId} not found`,
      );
    }
    return this.connectionCredentials.forStore<ShopifyCredentials>(connection);
  }
}
