import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { CreateCollectionRuleOverrideBody } from '@app/shared';
import { CollectionRuleOverrideService } from './collection-rule-override.service';
import { SyncResourceService } from '../sync-resources/sync-resource.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('CollectionRuleOverrideService', () => {
  let prisma: {
    syncResource: { findFirst: jest.Mock };
    collectionRuleOverride: { create: jest.Mock; upsert: jest.Mock };
  };
  let service: CollectionRuleOverrideService;

  const dto = (syncResourceId: string) =>
    ({
      provider: 'shopify',
      syncResourceId,
      rules: [],
    }) as unknown as CreateCollectionRuleOverrideBody;

  beforeEach(() => {
    prisma = {
      // Only sr-own belongs to the caller's tenant
      syncResource: {
        findFirst: jest.fn(
          ({ where }: { where: { id: string; tenantId: string } }) =>
            Promise.resolve(
              where.id === 'sr-own' && where.tenantId === TENANT
                ? { id: where.id }
                : null,
            ),
        ),
      },
      collectionRuleOverride: {
        create: jest.fn().mockResolvedValue({ id: 'o1' }),
        upsert: jest.fn().mockResolvedValue({ id: 'o1' }),
      },
    };
    service = new CollectionRuleOverrideService(
      prisma as unknown as PrismaService,
      {} as SyncResourceService,
    );
  });

  it("does not create an override on another tenant's sync resource", async () => {
    await expect(service.create(TENANT, dto('sr-foreign'))).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.collectionRuleOverride.create).not.toHaveBeenCalled();
  });

  it("does not upsert an override on another tenant's sync resource", async () => {
    await expect(service.upsert(TENANT, dto('sr-foreign'))).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.collectionRuleOverride.upsert).not.toHaveBeenCalled();
  });

  it('creates and upserts on the caller’s own sync resource', async () => {
    await service.create(TENANT, dto('sr-own'));
    await service.upsert(TENANT, dto('sr-own'));
    expect(prisma.collectionRuleOverride.create).toHaveBeenCalled();
    expect(prisma.collectionRuleOverride.upsert).toHaveBeenCalled();
  });
});
