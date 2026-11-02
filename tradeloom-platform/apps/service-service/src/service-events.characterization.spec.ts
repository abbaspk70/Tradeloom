import { Prisma } from '@prisma/client';
import { EventBusService, PrismaService } from '@app/shared';
import type { UpdateServiceDto } from '@app/shared';
import { ServiceService } from './service.service';
import { ServiceEvents } from './service-events';
import type { CustomFieldService } from './custom-field.service';
import type { ServiceIntegrity } from './service-integrity';

// Pins what service-service publishes for a sync (event data and the queries behind it),
// so moving the event code cannot change it unnoticed
const TENANT = '11111111-1111-4111-8111-111111111111';
const at = new Date('2026-01-02T03:04:05.000Z');

const template = {
  id: 'tpl1',
  tenantId: TENANT,
  key: 'skarmbyte',
  name: 'Skärmbyte',
  slug: 'skarmbyte',
  position: 5,
  isActive: true,
  isPrimary: true,
  description: { html_template: '<p>{name}</p>' },
  optionsLabel: null,
  options: [
    {
      id: 'o1',
      key: 'original',
      label: 'Original',
      position: 2,
      isActive: true,
      warrantyMonths: 12,
      durationMinutes: null,
      description: null,
    },
  ],
  ui: { icon: 'screen' },
  warrantyMonths: 6,
  seoTitleTemplate: '{template_name} {entity_name} – {price} kr',
  seoDescriptionTemplate: null,
  faq: [
    {
      question: 'Hur länge tar det för {entity_name}?',
      answer: '<p>Cirka {duration}</p>',
    },
  ],
  durationMinutes: 30,
  customFields: { symptoms: ['Sprucken skärm'], included: 'Test' },
};
const row = {
  id: 's1',
  tenantId: TENANT,
  name: 'iPhone 15 Skärmbyte Original',
  slug: 'iphone-15-skarmbyte-original',
  sku: 'SKU-1',
  serviceOptionId: 'o1',
  price: new Prisma.Decimal('599'),
  currency: 'SEK',
  seoTitle: null,
  seoDescription: null,
  image: null,
  icon: null,
  isActive: true,
  availability: 'order',
  leadTimeDays: 3,
  durationMinutes: null,
  campaignPrice: null,
  campaignStartsAt: null,
  campaignEndsAt: null,
  customFields: { included: 'Test och rengöring' },
  serviceTemplateId: 'tpl1',
  entityId: 'e1',
  entityVariantId: 'v1',
  createdAt: at,
  updatedAt: at,
};

describe('ServiceService sync event (characterization)', () => {
  it('publishes the service with its entity, variant, template and related services', async () => {
    const calls: [string, unknown][] = [];
    const record = (name: string, result: unknown) => (args: unknown) => {
      calls.push([name, args]);
      return Promise.resolve(result);
    };
    const prisma = {
      service: {
        findFirst: jest.fn(record('service.findFirst', row)),
        update: jest.fn(
          record('service.update', {
            ...row,
            price: new Prisma.Decimal('649'),
            serviceTemplate: template,
            serviceOption: template.options[0],
            entity: {
              id: 'e1',
              tenantId: TENANT,
              name: 'iPhone 15',
              slug: 'iphone-15',
              image: null,
              position: 3,
              attributeValues: [
                {
                  attributeValue: {
                    label: 'A3090',
                    position: 0,
                    attribute: { key: 'model_numbers' },
                  },
                },
              ],
              entityTypeId: 't1',
              parentId: 'p1',
              entityType: { id: 't1', key: 'device', label: 'Device' },
              parent: { id: 'p1', name: 'iPhone', slug: 'iphone', image: null },
            },
            entityVariant: { id: 'v1', name: 'Pro', slug: 'pro' },
          }),
        ),
        findMany: jest.fn(
          record('service.findMany', [
            {
              id: 's2',
              name: 'iPhone 15 Batteribyte',
              slug: 'iphone-15-batteribyte',
              sku: null,
              serviceOption: { key: null, position: 0 },
              price: new Prisma.Decimal('399'),
              currency: 'SEK',
              image: null,
              isActive: true,
              serviceTemplate: {
                id: 'tpl2',
                key: 'batteribyte',
                name: 'Batteribyte',
                position: 4,
              },
            },
          ]),
        ),
      },
    };
    const published: unknown[] = [];
    const eventBus = {
      publishServiceEvent: jest.fn((event: { timestamp: Date }) => {
        published.push({ ...event, timestamp: '<now>' });
        return Promise.resolve();
      }),
    };
    const service = new ServiceService(
      prisma as unknown as PrismaService,
      eventBus as unknown as EventBusService,
      new ServiceEvents(
        prisma as unknown as PrismaService,
        eventBus as unknown as EventBusService,
      ),
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
      // A price change checks no combination
      {} as ServiceIntegrity,
    );

    // A price change only: no relation lookups
    await service.update(TENANT, 's1', { price: 649 } as UpdateServiceDto);

    expect({ calls, published }).toMatchSnapshot();
  });
});
