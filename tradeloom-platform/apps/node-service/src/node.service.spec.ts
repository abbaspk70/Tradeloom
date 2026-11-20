import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { of, throwError } from 'rxjs';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { EventBusService, PrismaService } from '@app/shared';
import { NodeService } from './node.service';
import type { NodeEvents } from './node-events';
import type { ConfigService } from '@nestjs/config';

// Our Cloudinary account, as the services read it from config
const CLOUD_CONFIG = {
  get: () => 'tradeloom',
} as unknown as ConfigService;

const TENANT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

interface Row {
  id: string;
  tenantId: string;
  parentId: string | null;
  slug: string;
  name: string;
  position: number;
  image: string | null;
}
type Where = Partial<Row> & {
  tenantId_slug?: { tenantId: string; slug: string };
};

const row = (id: string, parentId: string | null, tenantId = TENANT): Row => ({
  id,
  tenantId,
  parentId,
  slug: id,
  name: id,
  position: 0,
  image: null,
});

const CLOUDINARY =
  'https://res.cloudinary.com/demo/image/upload/v1/t/nodes/a1.jpg';

// A tree in TENANT (root ← a ← a1) and a node of another tenant
function setup() {
  const rows: Row[] = [
    row('root', null),
    row('a', 'root'),
    row('a1', 'a'),
    row('foreign', null, OTHER),
  ];
  const matches = (r: Row, where: Where) =>
    Object.entries(where).every(
      ([key, value]) => r[key as keyof Row] === value,
    );
  const owned = (tenantId: string) => ({ id: 'x', tenantId });
  const prisma = {
    node: {
      findFirst: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(rows.find((r) => matches(r, where)) ?? null),
      ),
      findUnique: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(
          rows.find(
            (r) =>
              r.tenantId === where.tenantId_slug?.tenantId &&
              r.slug === where.tenantId_slug?.slug,
          ) ?? null,
        ),
      ),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(({ data }: { data: Row }) =>
        Promise.resolve({ ...data, id: 'new' }),
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: Partial<Row> }) =>
          Promise.resolve({ ...rows.find((r) => r.id === where.id), ...data }),
      ),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    // Only TENANT owns entities, groups and types with id 'own'
    entity: {
      findFirst: jest.fn(
        ({ where }: { where: { id: string; tenantId: string } }) =>
          Promise.resolve(
            where.id === 'own' && where.tenantId === TENANT
              ? owned(TENANT)
              : null,
          ),
      ),
    },
    nodeGroup: {
      findFirst: jest.fn(
        ({ where }: { where: { id: string; tenantId: string } }) =>
          Promise.resolve(
            where.id === 'own' && where.tenantId === TENANT
              ? owned(TENANT)
              : null,
          ),
      ),
    },
    nodeType: {
      findFirst: jest.fn(
        ({ where }: { where: { id: string; tenantId: string } }) =>
          Promise.resolve(
            where.id === 'own' && where.tenantId === TENANT
              ? owned(TENANT)
              : null,
          ),
      ),
    },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };
  // image-service copies an address to Cloudinary; a "missing" address fails
  const imageClient = {
    send: jest.fn((_pattern: string, payload: { sourceUrl: string }) =>
      payload.sourceUrl.includes('missing')
        ? throwError(() => ({ status: 400, message: 'Resource not found' }))
        : of({ url: CLOUDINARY }),
    ),
  };
  const service = new NodeService(
    prisma as unknown as PrismaService,
    imageClient as unknown as ClientProxy,
    {} as EventBusService,
    events as unknown as NodeEvents,
    CLOUD_CONFIG,
  );
  return { prisma, events, imageClient, rows, service };
}

describe('NodeService', () => {
  describe('create', () => {
    it('creates in the caller’s tenant with a slug from the name and publishes it', async () => {
      const { prisma, events, service } = setup();
      await service.create(TENANT, {
        name: 'Laga Skärm',
        parentId: 'root',
      } as never);
      expect(prisma.node.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: TENANT,
          slug: 'laga-skarm',
          parentId: 'root',
        }) as unknown,
      });
      expect(events.publish).toHaveBeenCalledWith(
        TENANT,
        expect.objectContaining({ id: 'new' }),
        'created',
      );
    });

    it('refuses a slug the tenant already uses', async () => {
      const { prisma, service } = setup();
      await expect(
        service.create(TENANT, { name: 'x', slug: 'a' } as never),
      ).rejects.toThrow(ConflictException);
      expect(prisma.node.create).not.toHaveBeenCalled();
    });

    it.each([
      ['parentId', 'foreign', 'Parent node not found'],
      ['entityId', 'foreign', 'Entity not found'],
      ['nodeGroupId', 'foreign', 'NodeGroup not found'],
      ['nodeTypeId', 'foreign', 'NodeType not found'],
    ])('refuses a %s of another tenant', async (field, value, message) => {
      const { prisma, service } = setup();
      await expect(
        service.create(TENANT, { name: 'x', [field]: value } as never),
      ).rejects.toThrow(new NotFoundException(message));
      expect(prisma.node.create).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('does not find a node of another tenant', async () => {
      const { service } = setup();
      await expect(service.findOne(TENANT, 'foreign')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('does not update a node of another tenant', async () => {
      const { prisma, service } = setup();
      await expect(
        service.update(TENANT, 'foreign', { name: 'x' } as never),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.node.update).not.toHaveBeenCalled();
    });

    it('moves a node and publishes it with how it was', async () => {
      const { prisma, events, service } = setup();
      await service.update(TENANT, 'a1', { parentId: 'root' } as never);
      expect(prisma.node.update).toHaveBeenCalledWith({
        where: { id: 'a1' },
        data: { parentId: 'root' },
      });
      expect(events.publish).toHaveBeenCalledWith(
        TENANT,
        expect.objectContaining({ parentId: 'root' }),
        'updated',
        expect.objectContaining({ parentId: 'a' }),
      );
    });

    it.each([
      ['itself', 'a'],
      ['its child', 'a1'],
    ])('refuses to move a node under %s', async (_what, parentId) => {
      const { prisma, service } = setup();
      await expect(
        service.update(TENANT, 'a', { parentId } as never),
      ).rejects.toThrow(
        'A node cannot be moved under itself or one of its descendants',
      );
      expect(prisma.node.update).not.toHaveBeenCalled();
    });

    it('refuses a parent of another tenant and a slug already used', async () => {
      const { service } = setup();
      await expect(
        service.update(TENANT, 'a1', { parentId: 'foreign' } as never),
      ).rejects.toThrow('Parent node not found');
      await expect(
        service.update(TENANT, 'a1', { slug: 'root' } as never),
      ).rejects.toThrow(ConflictException);
    });

    it('allows clearing the parent', async () => {
      const { prisma, service } = setup();
      await service.update(TENANT, 'a1', { parentId: null } as never);
      expect(prisma.node.update).toHaveBeenCalledWith({
        where: { id: 'a1' },
        data: { parentId: null },
      });
    });
  });

  describe('image', () => {
    it('copies an address to Cloudinary before saving and stores the copy', async () => {
      const { prisma, imageClient, service } = setup();
      await service.update(TENANT, 'a1', {
        image: 'https://shop.example/a1.jpg',
      } as never);
      expect(imageClient.send).toHaveBeenCalledWith(
        MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL,
        expect.objectContaining({
          tenantId: TENANT,
          sourceUrl: 'https://shop.example/a1.jpg',
          folder: 'nodes',
          publicId: 'a1',
        }),
      );
      expect(prisma.node.update).toHaveBeenCalledWith({
        where: { id: 'a1' },
        data: { image: CLOUDINARY },
      });
    });

    it('refuses an address that cannot be copied and saves nothing', async () => {
      const { prisma, service } = setup();
      const save = service.create(TENANT, {
        name: 'B',
        image: 'https://shop.example/missing.jpg',
      } as never);
      await expect(save).rejects.toBeInstanceOf(BadRequestException);
      await expect(save).rejects.toThrow(
        'The image https://shop.example/missing.jpg could not be copied: Resource not found',
      );
      expect(prisma.node.create).not.toHaveBeenCalled();
    });

    it('clears an image sent as empty and keeps one sent unchanged', async () => {
      const { prisma, imageClient, rows, service } = setup();
      rows[2].image = CLOUDINARY;
      await service.update(TENANT, 'a1', {
        image: '',
        imageAltText: '',
      } as never);
      expect(prisma.node.update).toHaveBeenLastCalledWith({
        where: { id: 'a1' },
        data: { image: null, imageAltText: null },
      });
      rows[2].image = 'https://shop.example/old.jpg';
      await service.update(TENANT, 'a1', {
        image: 'https://shop.example/old.jpg',
      } as never);
      expect(prisma.node.update).toHaveBeenLastCalledWith({
        where: { id: 'a1' },
        data: {},
      });
      expect(imageClient.send).not.toHaveBeenCalled();
    });

    it('writes an imported copy back only while the node still has the image it replaces', async () => {
      const { prisma, events, service } = setup();
      await expect(
        service.updateImage(TENANT, 'a1', CLOUDINARY, null),
      ).resolves.toEqual({ success: true });
      expect(prisma.node.updateMany).toHaveBeenCalledWith({
        where: { id: 'a1', tenantId: TENANT, image: null },
        data: { image: CLOUDINARY },
      });
      expect(events.publish).toHaveBeenCalledWith(
        TENANT,
        { id: 'a1' },
        'updated',
        expect.objectContaining({ image: null }),
      );

      // Edited while the copy ran: the edit wins, nothing is published
      events.publish.mockClear();
      prisma.node.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.updateImage(TENANT, 'a1', CLOUDINARY, null),
      ).resolves.toEqual({ success: false });
      expect(events.publish).not.toHaveBeenCalled();
    });

    it('never writes an image back to a node of another tenant', async () => {
      const { prisma, service } = setup();
      await expect(
        service.updateImage(TENANT, 'foreign', CLOUDINARY, null),
      ).resolves.toEqual({ success: false });
      expect(prisma.node.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('reorder', () => {
    it('writes positions descending, each scoped to the tenant and parent', async () => {
      const { prisma, events, service } = setup();
      await service.reorder(TENANT, 'root', {
        nodeIds: ['a', 'foreign'],
      });
      expect(prisma.node.updateMany.mock.calls).toEqual([
        [
          {
            where: { id: 'a', tenantId: TENANT, parentId: 'root' },
            data: { position: 1 },
          },
        ],
        [
          {
            where: { id: 'foreign', tenantId: TENANT, parentId: 'root' },
            data: { position: 0 },
          },
        ],
      ]);
      // The parent's children list changed
      expect(events.publish).toHaveBeenCalledWith(
        TENANT,
        expect.objectContaining({ id: 'root' }),
        'updated',
        expect.anything(),
      );
    });
  });
});
