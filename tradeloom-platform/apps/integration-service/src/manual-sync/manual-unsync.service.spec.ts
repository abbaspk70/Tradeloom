import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import { ManualUnsyncService } from './manual-unsync.service';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import type { IntegrationLogService } from '../logs/integration-log.service';

// The service imports ShopifyApiService for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('ManualUnsyncService.clearSyncRecordsByType', () => {
  it('logs a clear across every provider with provider null, not a made-up value', async () => {
    const prisma = {
      syncResource: {
        count: jest.fn().mockResolvedValue(2),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
    };
    const logs = { create: jest.fn().mockResolvedValue({}) };
    const service = new ManualUnsyncService(
      {} as ConnectionCredentialsService,
      prisma as unknown as PrismaService,
      {} as ShopifyApiService,
      logs as unknown as IntegrationLogService,
    );

    await service.clearSyncRecordsByType(TENANT, 'node');

    expect(prisma.syncResource.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, resourceType: 'node' },
    });
    expect(logs.create).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ provider: null }),
    );
  });
});

describe('ManualUnsyncService.unsyncEntity', () => {
  it('limits a connection-specific unsync to that connection’s provider', async () => {
    const prisma = {
      entity: { findFirst: jest.fn().mockResolvedValue({ id: 'e1' }) },
      externalConnection: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'c1', provider: 'shopify' }),
      },
      syncResource: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new ManualUnsyncService(
      {} as ConnectionCredentialsService,
      prisma as unknown as PrismaService,
      {} as ShopifyApiService,
      {} as IntegrationLogService,
    );

    await service.unsyncEntity(TENANT, 'e1', { connectionId: 'c1' });

    expect(prisma.externalConnection.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', tenantId: TENANT, isActive: true },
    });
    expect(prisma.syncResource.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: TENANT,
        resourceId: 'e1',
        provider: 'shopify',
      }) as unknown,
    });
  });
});

describe('ManualUnsyncService unknown resources', () => {
  const setup = (syncRecords: number) => {
    const prisma = {
      entity: { findFirst: jest.fn().mockResolvedValue(null) },
      syncResource: {
        count: jest.fn().mockResolvedValue(syncRecords),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new ManualUnsyncService(
      {} as ConnectionCredentialsService,
      prisma as unknown as PrismaService,
      {} as ShopifyApiService,
      {} as IntegrationLogService,
    );
    return { prisma, service };
  };

  it('unsyncs a deleted entity that still has sync records (a rejected delete)', async () => {
    const { prisma, service } = setup(1);
    await service.unsyncEntity(TENANT, 'gone');
    expect(prisma.syncResource.findMany).toHaveBeenCalled();
  });

  it('returns 404 for an id with neither an entity nor sync records', async () => {
    const { service } = setup(0);
    await expect(service.unsyncEntity(TENANT, 'unknown')).rejects.toThrow(
      NotFoundException,
    );
  });
});
