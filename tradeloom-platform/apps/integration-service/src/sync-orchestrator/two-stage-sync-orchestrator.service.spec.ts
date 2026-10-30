import { EventBusService, PrismaService } from '@app/shared';
import { TwoStageSyncOrchestratorService } from './two-stage-sync-orchestrator.service';
import type { RelationshipBuilderService } from '../sync-engine/relationship-builder.service';
import type { FieldMappingFilterService } from '../sync-engine/field-mapping-filter.service';

// The service imports RelationshipBuilderService for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

// Like a Prisma query: nothing is written until the result is awaited
const lazyQuery = <T>(result: T, onRun: () => void) => ({
  then: (resolve: (value: T) => unknown, reject?: (e: unknown) => unknown) => {
    onRun();
    return Promise.resolve(result).then(resolve, reject);
  },
});

describe('TwoStageSyncOrchestratorService', () => {
  it('records a Stage 2 failure on the operation', async () => {
    const writes: unknown[] = [];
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
        update: jest.fn((args: { data: unknown }) =>
          lazyQuery({ stage1Completed: 1, totalResources: 1 }, () =>
            writes.push(args.data),
          ),
        ),
      },
      mappingSet: {
        findMany: jest.fn().mockResolvedValue([{ fieldMappings: [] }]),
      },
    };
    const relationshipBuilder = {
      buildBulkRelationships: jest
        .fn()
        .mockRejectedValue(new Error('Shopify down')),
    };
    const service = new TwoStageSyncOrchestratorService(
      prisma as unknown as PrismaService,
      {} as EventBusService,
      relationshipBuilder as unknown as RelationshipBuilderService,
      {
        hasReferenceFields: () => true,
      } as unknown as FieldMappingFilterService,
    );

    await service.onStage1ResourceComplete('op1');
    // Stage 2 runs in the background; let its rejection handler finish
    await new Promise((resolve) => setImmediate(resolve));

    expect(relationshipBuilder.buildBulkRelationships).toHaveBeenCalledWith(
      'op1',
    );
    expect(writes).toContainEqual(
      expect.objectContaining({ stage2Status: 'failed' }),
    );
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
      {} as RelationshipBuilderService,
      {} as FieldMappingFilterService,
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
