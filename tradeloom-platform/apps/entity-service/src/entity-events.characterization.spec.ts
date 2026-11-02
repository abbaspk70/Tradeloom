import { ClientProxy } from '@nestjs/microservices';
import { EventBusService, PrismaService } from '@app/shared';
import { EntityService } from './entity.service';
import { EntityEvents } from './entity-events';

// Pins what entity-service publishes for a sync (event data and the queries behind it),
// so moving the event code cannot change it unnoticed
const TENANT = '11111111-1111-4111-8111-111111111111';
const at = new Date('2026-01-02T03:04:05.000Z');

const row = {
  id: 'e1',
  tenantId: TENANT,
  name: 'iPhone 15',
  slug: 'iphone-15',
  image: 'https://img/old.jpg',
  metadata: { year: 2023 },
  position: 3,
  entityTypeId: 't1',
  parentId: 'p1',
  createdAt: at,
  updatedAt: at,
  attributeValues: [
    {
      attributeValue: {
        label: 'Blå',
        position: 0,
        attribute: { key: 'color' },
      },
    },
    {
      attributeValue: {
        label: 'A3090',
        position: 0,
        attribute: { key: 'model_numbers' },
      },
    },
    {
      attributeValue: {
        label: 'Svart',
        position: 1,
        attribute: { key: 'color' },
      },
    },
  ],
};

describe('EntityService sync event (characterization)', () => {
  it('publishes the entity with its type, parent, children and nodes', async () => {
    const calls: [string, unknown][] = [];
    const record = (name: string, result: unknown) => (args: unknown) => {
      calls.push([name, args]);
      return Promise.resolve(result);
    };
    const prisma = {
      entity: {
        findFirst: jest.fn(record('entity.findFirst', row)),
        update: jest.fn(
          record('entity.update', {
            ...row,
            image: 'https://img/new.jpg',
            entityType: {
              id: 't1',
              key: 'device',
              label: 'Device',
              tenantId: TENANT,
            },
            parent: {
              id: 'p1',
              name: 'iPhone',
              slug: 'iphone',
              image: null,
              entityType: { key: 'series', label: 'Series' },
            },
          }),
        ),
        findMany: jest.fn(
          record('entity.findMany', [
            {
              id: 'c1',
              name: 'iPhone 15 Pro',
              slug: 'iphone-15-pro',
              image: null,
              position: 1,
            },
          ]),
        ),
      },
      node: {
        findMany: jest.fn(
          record('node.findMany', [
            {
              id: 'n1',
              name: 'Laga iPhone 15',
              slug: 'laga-iphone-15',
              title: 'Laga',
              shortDescription: null,
              descriptionHtml: null,
              image: null,
              seoTitle: null,
              seoDescription: null,
              isActive: true,
              isPrimary: false,
              isMenuItem: true,
              position: 0,
              nodeType: { key: 'service', label: 'Service' },
              nodeGroup: { name: 'Reparation', iconUrl: null, position: 2 },
            },
          ]),
        ),
      },
    };
    const published: unknown[] = [];
    const eventBus = {
      publishEntityEvent: jest.fn((event: { timestamp: Date }) => {
        published.push({ ...event, timestamp: '<now>' });
        return Promise.resolve();
      }),
    };
    const service = new EntityService(
      prisma as unknown as PrismaService,
      {} as ClientProxy,
      eventBus as unknown as EventBusService,
      new EntityEvents(
        prisma as unknown as PrismaService,
        eventBus as unknown as EventBusService,
      ),
    );

    await service.updateImage(TENANT, 'e1', 'https://img/new.jpg');

    expect({ calls, published }).toMatchSnapshot();
  });
});
