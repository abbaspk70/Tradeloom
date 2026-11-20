import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { ImageQueueService } from './image-queue.service';
import type { ImageService } from './image.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const queue = { getFailed: jest.fn(), getJob: jest.fn(), close: jest.fn() };
jest.mock('bullmq', () => ({
  Queue: jest.fn(() => queue),
  Worker: jest.fn(),
}));

const job = (
  id: string,
  tenantId: string,
  resourceType: 'entity' | 'node',
  attemptsMade: number,
  finishedOn: number,
  recordName?: string,
) => ({
  id,
  data: {
    tenantId,
    resourceType,
    resourceId: `r-${id}`,
    recordName,
    sourceUrl: `https://shop.example/${id}.jpg`,
  },
  opts: { attempts: 3 },
  attemptsMade,
  finishedOn,
  timestamp: 0,
  failedReason: 'Resource not found',
  remove: jest.fn(),
});

describe('ImageQueueService copy failures', () => {
  const service = new ImageQueueService(
    {} as ImageService,
    { get: () => undefined } as unknown as ConfigService,
  );
  beforeEach(() => jest.clearAllMocks());

  it("lists the tenant's copies that failed every attempt, newest first", async () => {
    queue.getFailed.mockResolvedValue([
      job('1', TENANT, 'entity', 3, 1_000, 'iPhone 15'),
      job('2', TENANT, 'node', 3, 3_000, 'iPhone 15 Skal'),
      // Still being retried
      job('3', TENANT, 'entity', 1, 4_000),
      // Another tenant's
      job('4', OTHER, 'entity', 3, 5_000),
      // Queued before names were sent
      job('5', TENANT, 'entity', 3, 2_000),
    ]);
    const failures = await service.copyFailures(TENANT);
    expect(failures.map((f) => [f.id, f.recordName])).toEqual([
      ['2', 'iPhone 15 Skal'],
      ['5', null],
      ['1', 'iPhone 15'],
    ]);
    expect(failures[2]).toEqual({
      id: '1',
      resourceType: 'entity',
      resourceId: 'r-1',
      recordName: 'iPhone 15',
      sourceUrl: 'https://shop.example/1.jpg',
      reason: 'Resource not found',
      failedAt: new Date(1_000).toISOString(),
    });
    expect(
      (await service.copyFailures(TENANT, 'node')).map((f) => f.id),
    ).toEqual(['2']);
  });

  it("dismisses only the tenant's own failures", async () => {
    const own = job('1', TENANT, 'entity', 3, 1_000);
    queue.getJob.mockResolvedValue(own);
    await expect(service.dismissCopyFailure(TENANT, '1')).resolves.toEqual({
      success: true,
    });
    expect(own.remove).toHaveBeenCalled();

    const theirs = job('4', OTHER, 'entity', 3, 1_000);
    queue.getJob.mockResolvedValue(theirs);
    await expect(service.dismissCopyFailure(TENANT, '4')).rejects.toThrow(
      NotFoundException,
    );
    expect(theirs.remove).not.toHaveBeenCalled();

    queue.getJob.mockResolvedValue(undefined);
    await expect(service.dismissCopyFailure(TENANT, 'gone')).rejects.toThrow(
      NotFoundException,
    );
  });
});
