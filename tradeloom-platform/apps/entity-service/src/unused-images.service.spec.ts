import { of, throwError } from 'rxjs';
import type { ClientProxy } from '@nestjs/microservices';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '@app/shared';
import { UnusedImagesService } from './unused-images.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const url = (id: string) =>
  `https://res.cloudinary.com/tradeloom/image/upload/v1/${TENANT}/${id}.jpg`;
const stored = (id: string, createdAt: string) => ({
  publicId: `${TENANT}/${id}`,
  url: url(id),
  createdAt,
  bytes: 1000,
});
const NOW = new Date('2026-11-20T12:00:00Z');

const setup = (failDelete = false) => {
  const send = jest.fn((pattern: string, payload: { publicId?: string }) => {
    if (pattern === 'image.list_tenant') {
      return of([
        stored('entities/iphone', '2026-10-01T00:00:00Z'),
        stored('entities/old-iphone', '2026-09-01T00:00:00Z'),
        stored('nodes/cancelled', '2026-11-01T00:00:00Z'),
        stored('chat/logo', '2026-10-15T00:00:00Z'),
        // Uploaded an hour ago: a form may still be open
        stored('entities/new-upload', '2026-11-20T11:00:00Z'),
      ]);
    }
    if (failDelete && payload.publicId?.endsWith('cancelled')) {
      return throwError(() => new Error('Cloudinary is down'));
    }
    return of(true);
  });
  const prisma = {
    entity: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ image: url('entities/iphone') }]),
    },
    node: { findMany: jest.fn().mockResolvedValue([]) },
    nodeGroup: { findMany: jest.fn().mockResolvedValue([]) },
    serviceTemplate: { findMany: jest.fn().mockResolvedValue([]) },
    // The chat widget's logo is in use like a record's image
    chatSettings: {
      findUnique: jest.fn().mockResolvedValue({ logoUrl: url('chat/logo') }),
    },
  };
  const service = new UnusedImagesService(
    prisma as unknown as PrismaService,
    { send } as unknown as ClientProxy,
    { get: () => 'tradeloom' } as unknown as ConfigService,
  );
  return { service, send };
};

describe('UnusedImagesService', () => {
  it('lists the stored images no record uses, oldest first, leaving out the last day', async () => {
    const { service } = setup();
    const report = await service.report(TENANT, NOW);
    expect(report.images.map((image) => image.publicId)).toEqual([
      `${TENANT}/entities/old-iphone`,
      `${TENANT}/nodes/cancelled`,
    ]);
    expect(report.inUse).toBe(2);
    expect(report.recent).toBe(1);
  });

  it("deletes only chosen images still unused in the tenant's folder", async () => {
    const { service, send } = setup(true);
    const result = await service.delete(TENANT, [
      `${TENANT}/entities/old-iphone`,
      `${TENANT}/entities/iphone`,
      '22222222-2222-4222-8222-222222222222/entities/theirs',
      `${TENANT}/nodes/cancelled`,
    ]);
    const deletes = send.mock.calls
      .filter(([pattern]) => pattern === 'image.delete')
      .map(([, payload]) => payload.publicId);
    expect(deletes).toEqual([
      `${TENANT}/entities/old-iphone`,
      `${TENANT}/nodes/cancelled`,
    ]);
    expect(result).toEqual({
      deleted: 1,
      skipped: 2,
      failed: [
        { publicId: `${TENANT}/nodes/cancelled`, error: 'Cloudinary is down' },
      ],
    });
  });
});
