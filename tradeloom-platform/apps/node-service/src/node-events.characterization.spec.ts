import { ClientProxy } from '@nestjs/microservices';
import { Prisma } from '@prisma/client';
import { EventBusService, PrismaService } from '@app/shared';
import { NodeService } from './node.service';
import { NodeEvents } from './node-events';

// Pins what node-service publishes for a sync (event data and the queries behind it),
// so moving the event code cannot change it unnoticed
const TENANT = '11111111-1111-4111-8111-111111111111';
const at = new Date('2026-01-02T03:04:05.000Z');

const nodeRow = {
  id: 'n1',
  tenantId: TENANT,
  name: 'Laga iPhone 15',
  slug: 'laga-iphone-15',
  title: 'Laga iPhone 15',
  shortDescription: null,
  descriptionHtml: '<p>x</p>',
  seoTitle: null,
  seoDescription: null,
  imageAltText: null,
  image: 'https://img/old.jpg',
  position: 2,
  isActive: true,
  isMenuItem: true,
  isPrimary: false,
  parentId: 'p1',
  entityId: 'e1',
  nodeGroupId: 'g1',
  nodeTypeId: 'nt1',
  createdAt: at,
  updatedAt: at,
};
const parentRow = { ...nodeRow, id: 'p1', slug: 'laga', parentId: null };

type Where = Record<string, unknown> & { id?: string; parentId?: string };

describe('NodeService sync event (characterization)', () => {
  it('publishes the node with its type, entity services, group, family and path', async () => {
    const calls: [string, unknown][] = [];
    const record = (name: string, args: unknown, result: unknown) => {
      calls.push([name, args]);
      return Promise.resolve(result);
    };
    const prisma = {
      node: {
        findFirst: jest.fn((args: { where: Where }) =>
          record(
            'node.findFirst',
            args,
            args.where.id === 'p1' ? parentRow : nodeRow,
          ),
        ),
        update: jest.fn((args: unknown) =>
          record('node.update', args, {
            ...nodeRow,
            image: 'https://img/new.jpg',
            entity: {
              id: 'e1',
              name: 'iPhone 15',
              slug: 'iphone-15',
              image: null,
              attributeValues: [
                {
                  attributeValue: {
                    label: 'A3090',
                    position: 0,
                    attribute: { key: 'model_numbers' },
                  },
                },
              ],
              entityType: { id: 't1', key: 'device', label: 'Device' },
              services: [
                {
                  id: 's1',
                  name: 'Batteribyte',
                  slug: 'batteribyte',
                  sku: null,
                  price: new Prisma.Decimal('399'),
                  currency: 'SEK',
                  variantKey: null,
                  image: null,
                  isActive: true,
                  serviceTemplate: {
                    id: 'tpl2',
                    key: 'batteribyte',
                    name: 'Batteribyte',
                    position: 4,
                    variantSchema: null,
                  },
                  entityVariant: null,
                },
                {
                  id: 's2',
                  name: 'Skärmbyte',
                  slug: 'skarmbyte',
                  sku: null,
                  price: new Prisma.Decimal('599'),
                  currency: 'SEK',
                  variantKey: null,
                  image: null,
                  isActive: true,
                  serviceTemplate: {
                    id: 'tpl1',
                    key: 'skarmbyte',
                    name: 'Skärmbyte',
                    position: 5,
                    variantSchema: null,
                  },
                  entityVariant: { id: 'v1', name: 'Pro' },
                },
              ],
            },
            nodeGroup: {
              id: 'g1',
              name: 'Reparation',
              iconUrl: 'https://icon',
            },
            parent: { id: 'p1', name: 'Laga', slug: 'laga' },
          }),
        ),
        findMany: jest.fn((args: { where: Where }) =>
          record(
            'node.findMany',
            args,
            args.where.parentId
              ? [{ id: 'c1', name: 'Child', slug: 'child', position: 0 }]
              : [
                  {
                    id: 'n2',
                    name: 'iPhone 15 Skal',
                    slug: 'iphone-15-skal',
                    title: null,
                    shortDescription: null,
                    descriptionHtml: null,
                    image: null,
                    isActive: true,
                    isPrimary: false,
                    position: 1,
                    nodeType: { key: 'product', label: 'Product' },
                  },
                ],
          ),
        ),
      },
      nodeType: {
        findFirst: jest.fn((args: unknown) =>
          record('nodeType.findFirst', args, {
            id: 'nt1',
            key: 'service',
            label: 'Service',
            description: null,
          }),
        ),
      },
    };
    const published: unknown[] = [];
    const eventBus = {
      publishNodeEvent: jest.fn((event: { timestamp: Date }) => {
        published.push({ ...event, timestamp: '<now>' });
        return Promise.resolve();
      }),
    };
    const service = new NodeService(
      prisma as unknown as PrismaService,
      {} as ClientProxy,
      eventBus as unknown as EventBusService,
      new NodeEvents(
        prisma as unknown as PrismaService,
        eventBus as unknown as EventBusService,
      ),
    );

    await service.updateImage(TENANT, 'n1', 'https://img/new.jpg');

    expect(published).toHaveLength(1);
    expect({ calls, published }).toMatchSnapshot();
  });
});
