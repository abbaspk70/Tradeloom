import type { Job } from 'bullmq';
import { PrismaService } from '@app/shared';
import { Stage2QueueService } from './stage2-queue.service';
import type { Stage2Job } from './stage2-queue.service';
import type { RelationshipBuilderService } from '../sync-engine/relationship-builder.service';
import type { RelationshipRetryService } from '../sync-engine/relationship-retry.service';

// The service imports RelationshipBuilderService for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

// Like a Prisma query: nothing is written until the result is awaited
const lazyQuery = (onRun: () => void) => ({
  then: (
    resolve: (value: unknown) => unknown,
    reject?: (e: unknown) => unknown,
  ) => {
    onRun();
    return Promise.resolve({}).then(resolve, reject);
  },
});

describe('Stage2QueueService', () => {
  const setup = () => {
    const writes: unknown[] = [];
    const prisma = {
      bulkSyncOperation: {
        update: jest.fn((args: { data: unknown }) =>
          lazyQuery(() => writes.push(args.data)),
        ),
        findUnique: jest.fn().mockResolvedValue({
          id: 'op1',
          tenantId: 't1',
          provider: 'shopify',
          resourceType: 'node',
        }),
      },
    };
    const builder = {
      buildBulkRelationships: jest
        .fn()
        .mockRejectedValue(new Error('Shopify down')),
    };
    const retry = {
      retryAllPendingRelationships: jest.fn().mockResolvedValue({
        total: 0,
        succeeded: 0,
        stillPending: 0,
        failed: 0,
      }),
    };
    const service = new Stage2QueueService(
      prisma as unknown as PrismaService,
      builder as unknown as RelationshipBuilderService,
      retry as unknown as RelationshipRetryService,
    );
    const run = (attemptsMade: number) =>
      (
        service as unknown as { process(job: Job<Stage2Job>): Promise<void> }
      ).process({
        data: { tenantId: 't1', operationId: 'op1' },
        attemptsMade,
        opts: { attempts: 5 },
      } as Job<Stage2Job>);
    const failed = (job: Partial<Job<Stage2Job>>) =>
      (
        service as unknown as {
          onJobFailed(job: Job<Stage2Job>, error: Error): Promise<void>;
        }
      ).onJobFailed(
        {
          data: { tenantId: 't1', operationId: 'op1' },
          ...job,
        } as Job<Stage2Job>,
        new Error('job stalled more than allowable limit'),
      );
    return { service, writes, builder, retry, run, failed };
  };

  it('records a Stage 2 that BullMQ failed for stalling, which never ran process()', async () => {
    const { writes, failed } = setup();

    await failed({ attemptsMade: 4 });
    expect(writes).toEqual([]);

    await failed({ deferredFailure: 'job stalled more than allowable limit' });
    expect(writes).toContainEqual(
      expect.objectContaining({ stage2Status: 'failed' }),
    );
  });

  it('retries a failed Stage 2 and records the failure on the last attempt', async () => {
    const { writes, builder, run } = setup();

    await expect(run(0)).rejects.toThrow('Shopify down');
    expect(builder.buildBulkRelationships).toHaveBeenCalledWith('op1');
    expect(writes).toEqual([]);

    await expect(run(4)).rejects.toThrow('Shopify down');
    expect(writes).toContainEqual(
      expect.objectContaining({ stage2Status: 'failed' }),
    );
  });

  it('records a failure to queue Stage 2 on the operation', async () => {
    const { service, writes } = setup();
    (service as unknown as { queue: { add: jest.Mock } }).queue = {
      add: jest.fn().mockRejectedValue(new Error('redis down')),
    };

    await service.enqueue('t1', 'op1');

    expect(writes).toContainEqual(
      expect.objectContaining({ stage2Status: 'failed' }),
    );
  });

  it('retries pending relationships for the operation’s tenant after a Stage 2', async () => {
    const { builder, retry, run } = setup();
    builder.buildBulkRelationships.mockResolvedValue(undefined);

    await run(0);

    expect(retry.retryAllPendingRelationships).toHaveBeenCalledWith(
      't1',
      'shopify',
    );
  });
});
