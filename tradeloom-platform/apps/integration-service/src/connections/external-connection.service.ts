import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type {
  Provider,
  CreateExternalConnectionDto,
  UpdateExternalConnectionDto,
} from '@app/shared';
import { ExternalConnection, Prisma } from '@prisma/client';
import { ProviderRegistry } from '../providers/provider.registry';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import { normalizeShopDomain } from '../providers/shopify/shop-domain';

// Connection as returned by the API: secret credential fields removed
export type PublicExternalConnection = Omit<
  ExternalConnection,
  'credentials'
> & {
  credentials: Record<string, unknown>;
};

@Injectable()
export class ExternalConnectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerRegistry: ProviderRegistry,
    private readonly connectionCredentials: ConnectionCredentialsService,
  ) {}

  /**
   * Strips fields the provider's credential schema marks as secret ('password').
   * Non-secret values (shop domain, stored sales-channel config) are kept for the UI.
   * Unknown providers expose no credentials.
   */
  private toPublic(connection: ExternalConnection): PublicExternalConnection {
    const schema = this.providerRegistry.getCredentialSchema(
      connection.provider,
    );
    const stored = (connection.credentials ?? {}) as Record<string, unknown>;
    if (!schema) {
      return { ...connection, credentials: {} };
    }
    const secretKeys = new Set(
      schema.fields.filter((f) => f.type === 'password').map((f) => f.key),
    );
    return {
      ...connection,
      credentials: Object.fromEntries(
        Object.entries(stored).filter(([key]) => !secretKeys.has(key)),
      ),
    };
  }

  private async findOwned(
    tenantId: string,
    id: string,
  ): Promise<ExternalConnection> {
    const connection = await this.prisma.externalConnection.findFirst({
      where: { id, tenantId },
    });

    if (!connection) {
      throw new NotFoundException(
        `External connection with ID '${id}' not found`,
      );
    }

    return connection;
  }

  async create(
    tenantId: string,
    dto: CreateExternalConnectionDto,
  ): Promise<PublicExternalConnection> {
    // Check if connection for this provider already exists
    const existing = await this.prisma.externalConnection.findUnique({
      where: {
        tenantId_provider: {
          tenantId,
          provider: dto.provider,
        },
      },
    });

    if (existing) {
      throw new ConflictException(
        `External connection for provider '${dto.provider}' already exists`,
      );
    }

    const connection = await this.prisma.externalConnection.create({
      data: {
        tenantId,
        provider: dto.provider,
        name: dto.name,
        credentials: this.connectionCredentials.seal(
          tenantId,
          dto.provider,
          this.withValidShopifyCredentials(dto.provider, dto.credentials),
        ) as Prisma.InputJsonValue,
        isActive: dto.isActive ?? true,
      },
    });
    return this.toPublic(connection);
  }

  async findAll(tenantId: string): Promise<PublicExternalConnection[]> {
    const connections = await this.prisma.externalConnection.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    return connections.map((c) => this.toPublic(c));
  }

  async findOne(
    tenantId: string,
    id: string,
  ): Promise<PublicExternalConnection> {
    return this.toPublic(await this.findOwned(tenantId, id));
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateExternalConnectionDto,
  ): Promise<PublicExternalConnection> {
    const existing = await this.findOwned(tenantId, id);

    const { credentials, ...rest } = dto;

    // Merge: secrets are never sent back to the client, so a blank field means
    // "keep the stored value". Settings stored alongside (e.g. Shopify sales
    // channels) are preserved too.
    const mergedCredentials =
      credentials == null
        ? undefined
        : {
            ...((existing.credentials ?? {}) as Record<string, unknown>),
            ...Object.fromEntries(
              Object.entries(credentials).filter(
                ([, value]) => value !== '' && value != null,
              ),
            ),
          };

    const updated = await this.prisma.externalConnection.update({
      where: { id },
      data: {
        ...rest,
        ...(mergedCredentials && {
          credentials: this.connectionCredentials.seal(
            tenantId,
            existing.provider,
            this.withValidShopifyCredentials(
              existing.provider,
              mergedCredentials,
            ),
          ) as Prisma.InputJsonValue,
        }),
      },
    });
    return this.toPublic(updated);
  }

  // The shop domain is where the access token and server-side requests go: only a
  // real Shopify store domain is accepted, stored normalised. Something to sign in
  // with is required too
  private withValidShopifyCredentials(
    provider: Provider,
    credentials: Record<string, unknown>,
  ): Record<string, unknown> {
    if (provider !== 'shopify') return credentials;
    const shopDomain = normalizeShopDomain(credentials.shop_domain);
    if (!shopDomain) {
      throw new BadRequestException(
        'shop_domain must be your store domain, e.g. my-store.myshopify.com',
      );
    }
    // A custom app's token, or a Dev Dashboard app's client ID and secret
    const filled = (key: string) =>
      typeof credentials[key] === 'string' && credentials[key] !== '';
    if (
      !filled('access_token') &&
      !(filled('client_id') && filled('client_secret'))
    ) {
      throw new BadRequestException(
        'Fill in an access token, or a client ID and client secret',
      );
    }
    return { ...credentials, shop_domain: shopDomain };
  }

  async remove(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOwned(tenantId, id);

    await this.prisma.externalConnection.delete({
      where: { id },
    });

    return { success: true };
  }
}
