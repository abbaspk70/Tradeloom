import { Prisma } from '@prisma/client';
import type { EventBusService, PrismaService } from '@app/shared';
import { TwoStageSyncOrchestratorService } from './two-stage-sync-orchestrator.service';
import type { Stage2QueueService } from './stage2-queue.service';
import type { FieldMappingFilterService } from '../field-mapping-filter.service';
import { SourceDataService } from '../../source-data/source-data.service';
import type { RelationshipRetryService } from '../relationship-retry.service';
import { ManualSyncService } from '../../manual-sync/manual-sync.service';

// The data a resource syncs with (see docs/tech-debt/integration-service-split.md).
// SourceDataService is the one loader behind:
//   bulk Stage 1  - TwoStageSyncOrchestratorService.publishSyncEvent
//   bulk Stage 2  - RelationshipBuilderService / RelationshipRetryService
//   manual sync   - ManualSyncService.syncEntity / syncNode / syncService
// The snapshot holds the Prisma queries the loader makes and the data it
// produces; the other tests check that bulk and manual sync publish exactly it.

// The services import ProviderRegistry for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const TENANT = 't1';
const at = new Date('2026-10-01T10:00:00.000Z');

// The template's options (rows since docs/design/service-model.md)
const option = (key: string, label: string, position: number) => ({
  id: `o-${key}`,
  key,
  label,
  position,
  isActive: true,
  warrantyMonths: null,
  durationMinutes: null,
  durationMaxMinutes: null,
  description: null,
});
const proOption = {
  ...option('pro', 'Pro', 2),
  durationMinutes: 45,
  durationMaxMinutes: null,
};
const baseOption = option('base', 'Base', 1);
const template = {
  id: 'st1',
  key: 'repair',
  name: 'Repair',
  position: 3,
  isActive: true,
  optionsLabel: null,
  options: [proOption, baseOption],
  warrantyMonths: 12,
  seoTitleTemplate: '{template_name} {entity_name} – {price} kr',
  seoDescriptionTemplate: null,
  faq: [
    {
      question: 'Hur länge tar det för {entity_name}?',
      answer: '<p>Cirka {duration}</p>',
    },
  ],
  durationMinutes: 30,
  durationMaxMinutes: 60,
  customFields: { symptoms: ['Sprucken skärm'], included: 'Test' },
};
const variant = { id: 'v1', name: 'Pro', key: 'pro', position: 1 };
const service = {
  id: 's1',
  tenantId: TENANT,
  name: 'Screen repair Pro',
  slug: 'screen-repair-pro',
  sku: 'SR-PRO',
  price: new Prisma.Decimal('99.50'),
  currency: 'SEK',
  image: 'https://img.example/s1.png',
  isActive: true,
  availability: 'in_stock',
  leadTimeDays: null,
  durationMinutes: null,
  durationMaxMinutes: null,
  // Runs 2020–2099, so the snapshot does not depend on today
  campaignPrice: new Prisma.Decimal('89.00'),
  campaignStartsAt: new Date('2020-01-01T00:00:00.000Z'),
  campaignEndsAt: new Date('2099-01-01T00:00:00.000Z'),
  customFields: { included: 'Test och rengöring' },
  serviceOptionId: proOption.id,
  serviceOption: proOption,
  entityId: 'e1',
  entityVariantId: 'v1',
  serviceTemplateId: 'st1',
  createdAt: at,
  updatedAt: at,
  serviceTemplate: template,
  entityVariant: variant,
  entity: {
    id: 'e1',
    name: 'iPhone 15',
    slug: 'iphone-15',
    image: null,
    position: 2,
    attributeValues: [
      {
        attributeValue: {
          label: 'A3090',
          position: 0,
          attribute: { key: 'model_numbers' },
        },
      },
    ],
    entityType: { id: 'et1', key: 'device', label: 'Device' },
    parent: null,
  },
};
const relatedService = {
  ...service,
  id: 's2',
  name: 'Screen repair Base',
  slug: 'screen-repair-base',
  serviceOptionId: baseOption.id,
  serviceOption: baseOption,
  price: new Prisma.Decimal('79.00'),
};
const nodeGroup = { id: 'g1', name: 'Repairs', iconUrl: null };
const nodeType = { id: 'nt1', key: 'repair-page', label: 'Repair page' };
const entity = {
  id: 'e1',
  tenantId: TENANT,
  name: 'iPhone 15',
  slug: 'iphone-15',
  image: 'https://img.example/e1.png',
  position: 1,
  isActive: true,
  isPrimary: false,
  attributeValues: [
    {
      attributeValue: {
        label: 'Svart',
        position: 1,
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
  ],
  entityTypeId: 'et1',
  parentId: 'e0',
  createdAt: at,
  updatedAt: at,
  entityType: { id: 'et1', key: 'device', label: 'Device' },
  parent: {
    id: 'e0',
    name: 'iPhone',
    slug: 'iphone',
    image: null,
    position: 0,
  },
  children: [
    {
      id: 'e2',
      name: 'iPhone 15 Pro',
      slug: 'iphone-15-pro',
      image: null,
      position: 2,
    },
  ],
  nodes: [
    {
      id: 'n1',
      name: 'Screen',
      slug: 'screen',
      title: 'Screen repair',
      shortDescription: 'Fix it',
      descriptionHtml: '<p>Fix</p>',
      image: null,
      isActive: true,
      nodeGroup,
    },
  ],
  services: [service, relatedService],
};
const node = {
  id: 'n1',
  tenantId: TENANT,
  name: 'Screen',
  slug: 'screen',
  title: 'Screen repair',
  shortDescription: 'Fix it',
  descriptionHtml: '<p>Fix</p>',
  image: 'https://img.example/n1.png',
  isActive: true,
  isMenuItem: true,
  position: 4,
  seoTitle: 'Screen repair',
  seoDescription: 'Fast screen repair',
  canonicalUrl: null,
  entityId: 'e1',
  nodeGroupId: 'g1',
  nodeTypeId: 'nt1',
  parentId: null,
  createdAt: at,
  updatedAt: at,
  nodeType,
  nodeGroup,
  parent: null,
  children: [{ id: 'n2', name: 'Glass', slug: 'glass', position: 1 }],
  entity,
};
const relatedNode = {
  id: 'n3',
  name: 'Battery',
  slug: 'battery',
  title: 'Battery swap',
  image: null,
  isActive: true,
  position: 2,
  nodeType,
};

// One fixture per model for single reads, one list per model for findMany
const single: Record<string, unknown> = {
  entity,
  node,
  service,
  nodeType,
  entityType: entity.entityType,
  serviceTemplate: template,
};
const lists: Record<string, unknown[]> = {
  entity: entity.children,
  node: [relatedNode],
  service: [relatedService],
};

interface Query {
  model: string;
  method: string;
  args: unknown;
}

function recordingPrisma(queries: Query[]): PrismaService {
  const model = (name: string) =>
    new Proxy(
      {},
      {
        get: (_target, method: string) => (args: unknown) => {
          queries.push({ model: name, method, args });
          if (method === 'findMany') return Promise.resolve(lists[name] ?? []);
          return Promise.resolve(single[name] ?? null);
        },
      },
    );
  return new Proxy(
    {},
    { get: (_t, name: string) => model(name) },
  ) as PrismaService;
}

function recordingEventBus(published: unknown[]): EventBusService {
  const record = (event: { timestamp?: unknown }) => {
    // The publish time changes on every run
    const stable = { ...event };
    delete stable.timestamp;
    published.push(stable);
    return Promise.resolve();
  };
  return {
    publishEntityEvent: record,
    publishNodeEvent: record,
    publishServiceEvent: record,
  } as unknown as EventBusService;
}

const setup = () => {
  const queries: Query[] = [];
  const published: unknown[] = [];
  const prisma = recordingPrisma(queries);
  const eventBus = recordingEventBus(published);
  const sourceData = new SourceDataService(prisma);
  const orchestrator = new TwoStageSyncOrchestratorService(
    prisma,
    eventBus,
    {} as Stage2QueueService,
    {} as FieldMappingFilterService,
    sourceData,
  );
  const manual = new ManualSyncService(
    sourceData,
    eventBus,
    orchestrator,
    {} as RelationshipRetryService,
  );
  return { queries, published, sourceData, orchestrator, manual };
};

type ResourceType = 'entity' | 'node' | 'service';
const ids: Record<ResourceType, string> = {
  entity: 'e1',
  node: 'n1',
  service: 's1',
};

describe.each(['entity', 'node', 'service'] as const)(
  'sync data for a %s',
  (resourceType: ResourceType) => {
    const load = async () => {
      const { queries, sourceData } = setup();
      const data = await sourceData.load(
        TENANT,
        resourceType,
        ids[resourceType],
      );
      return { queries, data };
    };

    it('is loaded by SourceDataService (also bulk Stage 2 and retries)', async () => {
      expect(await load()).toMatchSnapshot();
    });

    it('is what bulk Stage 1 publishes', async () => {
      const { published, orchestrator } = setup();
      await (
        orchestrator as unknown as {
          publishSyncEvent(...args: unknown[]): Promise<void>;
        }
      ).publishSyncEvent(
        TENANT,
        'shopify',
        resourceType,
        ids[resourceType],
        'op1',
        'stage1_creation',
      );
      expect(published).toEqual([
        {
          tenantId: TENANT,
          resourceType,
          resourceId: ids[resourceType],
          action: 'updated',
          data: (await load()).data,
          metadata: {
            bulkOperationId: 'op1',
            syncStage: 'stage1_creation',
            provider: 'shopify',
          },
        },
      ]);
    });

    it('is what manual sync publishes', async () => {
      const { published, manual } = setup();
      const sync = {
        entity: () => manual.syncEntity(TENANT, 'e1'),
        node: () => manual.syncNode(TENANT, 'n1'),
        service: () => manual.syncService(TENANT, 's1'),
      }[resourceType];
      const result = await sync();
      expect(result.success).toBe(true);
      expect(published).toEqual([
        {
          tenantId: TENANT,
          resourceType,
          resourceId: ids[resourceType],
          action: 'updated',
          data: (await load()).data,
        },
      ]);
    });
  },
);

describe('a service’s priceFrom', () => {
  it('is the lowest current price of its own type for the device, filling {price_from}', async () => {
    const otherType = {
      ...relatedService,
      id: 's3',
      price: new Prisma.Decimal('49.00'),
      campaignPrice: null,
      serviceTemplateId: 'st2',
      serviceTemplate: { ...template, id: 'st2', key: 'other' },
    };
    const cheaperOption = {
      ...relatedService,
      price: new Prisma.Decimal('79.00'),
      campaignPrice: null,
    };
    const withPriceFrom = {
      ...service,
      serviceTemplate: {
        ...template,
        faq: [{ question: 'Vad kostar det?', answer: 'Kostar {price_from}.' }],
      },
    };
    const prisma = {
      service: {
        findFirst: () => Promise.resolve(withPriceFrom),
        findMany: () => Promise.resolve([cheaperOption, otherType]),
      },
      shopLocation: { findMany: () => Promise.resolve([]) },
      node: { findMany: () => Promise.resolve([]) },
      businessProfile: { findUnique: () => Promise.resolve(null) },
    } as unknown as PrismaService;

    const data = await new SourceDataService(prisma).service(TENANT, 's1');

    // Its own campaign price is 89, the other option 79; the other type's 49 is not its
    expect(data.priceFrom).toBe(79);
    expect(data.priceTo).toBe(89);
    expect(data.faq).toEqual([
      { question: 'Vad kostar det?', answer: 'Kostar från 79\u00a0kr.' },
    ]);
  });
});

describe('a service with a business profile', () => {
  it('labels in the profile’s language, links the booking page and names the provider', async () => {
    const prisma = {
      service: {
        findFirst: () =>
          Promise.resolve({
            ...service,
            campaignPrice: null,
            serviceTemplate: {
              ...template,
              faq: [{ question: 'Price?', answer: '{price_from}, {warranty}' }],
            },
          }),
        findMany: () =>
          Promise.resolve([{ ...relatedService, campaignPrice: null }]),
      },
      shopLocation: { findMany: () => Promise.resolve([]) },
      node: { findMany: () => Promise.resolve([]) },
      businessProfile: {
        findUnique: () =>
          Promise.resolve({
            name: 'PhoneNeed',
            website: 'https://phoneneed.se',
            email: null,
            phone: '08-123',
            bookingUrl: 'https://phoneneed.se/boka?r={service_slug}',
            locale: 'en-GB',
          }),
      },
    } as unknown as PrismaService;

    const data = await new SourceDataService(prisma).service(TENANT, 's1');

    expect(data.business).toEqual({
      name: 'PhoneNeed',
      website: 'https://phoneneed.se',
      email: null,
      phone: '08-123',
      locale: 'en-GB',
    });
    expect(data.bookingUrl).toBe(
      'https://phoneneed.se/boka?r=screen-repair-pro',
    );
    expect(data.warrantyLabel).toBe('12 months’ warranty');
    expect(data.durationLabel).toBe('45 min');
    expect(data.availabilityLabel).toBe('In stock');
    expect(data.faq[0].answer).toBe('from SEK 79, 12 months’ warranty');
    const [offer] = data.jsonLd['@graph'] as Record<string, unknown>[];
    expect(offer.provider).toEqual({
      '@type': 'Organization',
      '@id': 'https://phoneneed.se#organization',
      name: 'PhoneNeed',
      url: 'https://phoneneed.se',
      telephone: '08-123',
    });
  });
});

describe('a location’s sync data', () => {
  const row = {
    id: 'l1',
    tenantId: TENANT,
    name: 'PhoneNeed Odengatan',
    slug: 'stockholm-odengatan',
    street: 'Odengatan 27',
    district: 'Vasastan',
    postalCode: '113 51',
    city: 'Stockholm',
    country: 'SE',
    latitude: null,
    longitude: null,
    phone: null,
    email: 'odengatan@phoneneed.se',
    openingHours: {
      monday: [{ opens: '10:00', closes: '18:00' }],
      tuesday: [{ opens: '10:00', closes: '18:00' }],
    },
    isActive: true,
    position: 0,
    createdAt: at,
    updatedAt: at,
  };
  const profile = {
    name: 'PhoneNeed',
    website: 'https://phoneneed.se',
    email: 'support@phoneneed.se',
    phone: '0736350983',
    bookingUrl: null,
    locale: 'sv-SE',
  };
  const loader = (location: unknown) =>
    new SourceDataService({
      shopLocation: { findFirst: () => Promise.resolve(location) },
      businessProfile: { findUnique: () => Promise.resolve(profile) },
    } as unknown as PrismaService);

  it('fills a missing phone from the business, writes the hours and the LocalBusiness', async () => {
    const data = await loader(row).location(TENANT, 'l1');
    expect(data.phone).toBe('0736350983');
    expect(data.email).toBe('odengatan@phoneneed.se');
    expect(data.openingHoursLabel).toBe(
      'Måndag – Tisdag: 10:00 – 18:00\nOnsdag – Söndag: Stängt',
    );
    expect(data.business.name).toBe('PhoneNeed');
    expect(data.jsonLd).toMatchObject({
      '@type': 'LocalBusiness',
      telephone: '0736350983',
      parentOrganization: { name: 'PhoneNeed' },
    });
  });

  it('is not found in another tenant', async () => {
    await expect(loader(null).location(TENANT, 'l1')).rejects.toThrow(
      'Location l1 not found',
    );
  });
});
