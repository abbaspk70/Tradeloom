import { Prisma } from '@prisma/client';
import type { EventBusService, PrismaService } from '@app/shared';
import { TwoStageSyncOrchestratorService } from './two-stage-sync-orchestrator.service';
import type { Stage2QueueService } from './stage2-queue.service';
import { RelationshipBuilderService } from '../sync-engine/relationship-builder.service';
import type { FieldMappingFilterService } from '../sync-engine/field-mapping-filter.service';
import type { RelationshipRetryService } from '../sync-engine/relationship-retry.service';
import { ManualSyncService } from '../manual-sync/manual-sync.service';

// Characterization specs for the three integration-service copies of "the data a
// resource syncs with" (see docs/tech-debt/integration-service-split.md):
//   bulk Stage 1  - TwoStageSyncOrchestratorService.publishSyncEvent
//   bulk Stage 2  - RelationshipBuilderService.fetchSourceData
//   manual sync   - ManualSyncService.syncEntity / syncNode / syncService
// Each snapshot holds the Prisma queries a copy makes and the data it produces,
// so moving or merging the copies cannot change either unnoticed.

// The services import ProviderRegistry for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const TENANT = 't1';
const at = new Date('2026-10-01T10:00:00.000Z');

const template = {
  id: 'st1',
  key: 'repair',
  name: 'Repair',
  position: 3,
  variantSchema: {
    options: [
      { key: 'pro', label: 'Pro', position: 2 },
      { key: 'base', label: 'Base', position: 1 },
    ],
  },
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
  variantKey: 'pro',
  entityId: 'e1',
  entityVariantId: 'v1',
  serviceTemplateId: 'st1',
  metadata: { warranty: '12m' },
  createdAt: at,
  updatedAt: at,
  serviceTemplate: template,
  entityVariant: variant,
  entity: { id: 'e1', name: 'iPhone 15', slug: 'iphone-15' },
};
const relatedService = {
  ...service,
  id: 's2',
  name: 'Screen repair Base',
  slug: 'screen-repair-base',
  variantKey: 'base',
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
  metadata: { year: 2023 },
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
  metadata: null,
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
  const orchestrator = new TwoStageSyncOrchestratorService(
    prisma,
    eventBus,
    {} as Stage2QueueService,
    {} as FieldMappingFilterService,
  );
  const builder = new RelationshipBuilderService(
    {} as never,
    prisma,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const manual = new ManualSyncService(
    prisma,
    eventBus,
    orchestrator,
    {} as RelationshipRetryService,
  );
  return { queries, published, orchestrator, builder, manual };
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
    it('bulk Stage 1 (publishSyncEvent)', async () => {
      const { queries, published, orchestrator } = setup();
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
      expect({ queries, published }).toMatchSnapshot();
    });

    it('bulk Stage 2 (fetchSourceData)', async () => {
      const { queries, builder } = setup();
      const data = await (
        builder as unknown as {
          fetchSourceData(...args: unknown[]): Promise<unknown>;
        }
      ).fetchSourceData(TENANT, resourceType, ids[resourceType]);
      expect({ queries, data }).toMatchSnapshot();
    });

    it('manual sync', async () => {
      const { queries, published, manual } = setup();
      const sync = {
        entity: () => manual.syncEntity(TENANT, 'e1'),
        node: () => manual.syncNode(TENANT, 'n1'),
        service: () => manual.syncService(TENANT, 's1'),
      }[resourceType];
      const result = await sync();
      expect({ queries, published, result }).toMatchSnapshot();
    });
  },
);
