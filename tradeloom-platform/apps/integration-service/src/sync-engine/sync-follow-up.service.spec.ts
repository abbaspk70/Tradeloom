import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { EventBusService, PrismaService, SyncEvent } from '@app/shared';
import { SyncFollowUpService } from './sync-follow-up.service';
import type { SourceDataService } from '../source-data/source-data.service';
import type { DependentSyncService } from '../dependent-sync/dependent-sync.service';

// The services import ProviderRegistry for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

describe('SyncFollowUpService.withCampaignSwitch', () => {
  const start = '2026-12-01T00:00:00.000Z';
  const row = {
    entityId: 'e1',
    entityVariantId: null,
    serviceTemplateId: 't1',
    variantKey: null,
    name: 'Skärmbyte',
    slug: 'skarmbyte',
    sku: null,
    price: new Prisma.Decimal('1299'),
    campaignPrice: new Prisma.Decimal('999'),
    campaignStartsAt: new Date(start),
    campaignEndsAt: null,
    image: null,
    isActive: true,
  };
  const setup = (found: typeof row | null) => {
    const prisma = {
      service: { findFirst: jest.fn().mockResolvedValue(found) },
    };
    const sourceData = {
      load: jest.fn().mockResolvedValue({ id: 's1', price: 999 }),
    };
    const followUps = new SyncFollowUpService(
      prisma as unknown as PrismaService,
      {} as EventBusService,
      sourceData as unknown as SourceDataService,
      {} as DependentSyncService,
    );
    return { followUps, prisma };
  };
  const queued = {
    tenantId: 't1',
    resourceType: 'service',
    resourceId: 's1',
    action: 'updated',
    timestamp: new Date(),
    data: null,
    metadata: { campaignAt: start },
  } as SyncEvent;

  it('loads the data now and the price just before the moment as previous', async () => {
    const { followUps, prisma } = setup(row);
    const event = await followUps.withCampaignSwitch(queued, start);
    expect(event?.data).toEqual({ id: 's1', price: 999 });
    // Before the start the normal price applied: the price changed at the moment
    expect(event?.previous).toMatchObject({ price: 1299 });
    expect(prisma.service.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', id: 's1' } }),
    );
  });

  it('is null for a service deleted in the meantime', async () => {
    const { followUps } = setup(null);
    expect(await followUps.withCampaignSwitch(queued, start)).toBeNull();
  });
});

describe('SyncFollowUpService.withCurrentData', () => {
  const followUps = () =>
    new SyncFollowUpService(
      {} as PrismaService,
      {} as EventBusService,
      {
        load: jest.fn().mockRejectedValue(new NotFoundException('gone')),
      } as unknown as SourceDataService,
      {} as DependentSyncService,
    );
  const queued = (resourceType: 'trade_in' | 'entity') =>
    ({
      tenantId: 't1',
      resourceType,
      resourceId: 'iphone-15',
      action: 'updated',
      timestamp: new Date(),
      data: null,
      metadata: { dependentOf: 'trade_in_prices:iphone-15' },
    }) as SyncEvent;

  it('turns the job of a device left without trade-in prices into a delete of its entry', async () => {
    await expect(
      followUps().withCurrentData(queued('trade_in')),
    ).resolves.toMatchObject({
      resourceType: 'trade_in',
      action: 'deleted',
      data: null,
    });
  });

  it('skips other resources deleted in the meantime', async () => {
    await expect(
      followUps().withCurrentData(queued('entity')),
    ).resolves.toBeNull();
  });
});
