import { EventBusService, PrismaService } from '@app/shared';
import { TwoStageSyncOrchestratorService } from './two-stage-sync-orchestrator.service';
import type { Stage2QueueService } from './stage2-queue.service';
import type { FieldMappingFilterService } from '../sync-engine/field-mapping-filter.service';
import type { SourceDataService } from '../source-data/source-data.service';

// The service's imports reach ProviderRegistry, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

describe('TwoStageSyncOrchestratorService', () => {
  it('queues Stage 2 when the last Stage 1 resource finishes', async () => {
    const operation = {
      id: 'op1',
      tenantId: 't1',
      provider: 'shopify',
      resourceType: 'node',
      currentStage: 'stage1_creation',
    };
    const prisma = {
      bulkSyncOperation: {
        findUnique: jest.fn().mockResolvedValue(operation),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest
          .fn()
          .mockResolvedValue({ stage1Completed: 1, totalResources: 1 }),
      },
      mappingSet: {
        findMany: jest.fn().mockResolvedValue([{ fieldMappings: [] }]),
      },
    };
    const stage2Queue = { enqueue: jest.fn() };
    const service = new TwoStageSyncOrchestratorService(
      prisma as unknown as PrismaService,
      {} as EventBusService,
      stage2Queue as unknown as Stage2QueueService,
      {
        hasReferenceFields: () => true,
      } as unknown as FieldMappingFilterService,
      {} as SourceDataService,
    );

    await service.onStage1ResourceComplete('op1');

    expect(stage2Queue.enqueue).toHaveBeenCalledWith('t1', 'op1');
  });
});

describe('TwoStageSyncOrchestratorService.startBulkSync', () => {
  const setup = (resourceIds: string[]) => {
    const updates: unknown[] = [];
    const prisma = {
      bulkSyncOperation: {
        create: jest.fn().mockResolvedValue({ id: 'op1' }),
        update: jest.fn((args: { data: Record<string, unknown> }) => {
          updates.push(args.data);
          return Promise.resolve({
            id: 'op1',
            currentStage: 'stage1_creation',
            stage1Completed: 1,
            totalResources: 1,
          });
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue(null),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'op1' }),
      },
      node: {
        findMany: jest
          .fn()
          .mockResolvedValue(resourceIds.map((id) => ({ id }))),
      },
    };
    const service = new TwoStageSyncOrchestratorService(
      prisma as unknown as PrismaService,
      {} as EventBusService,
      {} as Stage2QueueService,
      {} as FieldMappingFilterService,
      {} as SourceDataService,
    );
    // Queueing is covered elsewhere; here only whether it succeeds matters
    const publish = jest.fn();
    (service as unknown as { publishSyncEvent: jest.Mock }).publishSyncEvent =
      publish;
    return { prisma, updates, publish, service };
  };

  it('completes an operation with nothing to sync instead of waiting forever', async () => {
    const { updates, publish, service } = setup([]);
    await service.startBulkSync('t1', 'shopify', 'node');

    expect(publish).not.toHaveBeenCalled();
    expect(updates).toContainEqual(
      expect.objectContaining({ currentStage: 'complete' }),
    );
  });

  it('tags events with the provider and drops unqueued resources from the total', async () => {
    const { prisma, updates, publish, service } = setup(['n1', 'n2']);
    publish
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('redis down'));

    await service.startBulkSync('t1', 'shopify', 'node');

    expect(publish).toHaveBeenCalledWith(
      't1',
      'shopify',
      'node',
      'n1',
      'op1',
      'stage1_creation',
    );
    expect(updates).toContainEqual({ totalResources: { decrement: 1 } });
    // The one queued resource had already finished, so Stage 2 starts now
    expect(prisma.bulkSyncOperation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStage: 'stage2_relationships',
        }) as unknown,
      }),
    );
  });
});
