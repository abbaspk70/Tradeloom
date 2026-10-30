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
