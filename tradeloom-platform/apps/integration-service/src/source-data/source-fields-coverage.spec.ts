import { Prisma } from '@prisma/client';
import type { PrismaService } from '@app/shared';
import { BaseProviderAdapter } from '../providers/base.adapter';
import {
  attributeSourceFields,
  customFieldSourceFields,
  entityPageSourceFields,
  getSourceFields,
} from '../providers/source-fields.constants';
import { SourceDataService } from './source-data.service';

// Exposes the path resolver the adapters use when they apply a field mapping
class PathResolver extends BaseProviderAdapter {
  readonly providerKey = 'test';
  readonly metadata = {} as BaseProviderAdapter['metadata'];
  getCredentialSchema = () =>
    ({}) as ReturnType<BaseProviderAdapter['getCredentialSchema']>;
  getTargetTypes = () => [];
  getFieldsForTargetType = () => [];
  getTransformers = () => [];
  transformField = () =>
    ({}) as ReturnType<BaseProviderAdapter['transformField']>;

  resolve(data: object, path: string): unknown {
    return this.getNestedValue(data as Record<string, unknown>, path);
  }
}

// Every column and relation filled, so an empty value means the loader drops it
const dates = { createdAt: new Date(0), updatedAt: new Date(0) };
const entityType = { id: 'et1', key: 'device', label: 'Device' };
const nodeType = { id: 'nt1', key: 'repair', label: 'Repair' };
const template = {
  id: 'st1',
  key: 'repair',
  name: 'Repair',
  slug: 'repair',
  position: 1,
  isPrimary: true,
  description: { html_template: '<p>{{name}}</p>' },
  optionsLabel: 'Skärmtyp',
  options: [
    {
      id: 'o1',
      key: 'base',
      label: 'Base',
      position: 1,
      isActive: true,
      warrantyMonths: null,
      durationMinutes: null,
      durationMaxMinutes: null,
      description: 'Bas till {entity_name}',
    },
  ],
  ui: { icon: 'wrench', badge: 'Populärast', color: '#f00' },
  warrantyMonths: 12,
  durationMinutes: 30,
  durationMaxMinutes: 60,
  seoTitleTemplate: '{template_name} {entity_name}',
  seoDescriptionTemplate: 'Laga {entity_name}',
  faq: [{ question: 'Hur länge?', answer: 'En timme' }],
  customFields: { symptoms: ['Sprucken skärm'] },
};
const service = {
  id: 's1',
  name: 'Repair base',
  slug: 'repair-base',
  sku: 'SKU1',
  price: new Prisma.Decimal('99.50'),
  currency: 'SEK',
  serviceOption: template.options[0],
  seoTitle: 'Repair',
  seoDescription: 'Repair it',
  image: 'https://img/s1.png',
  isActive: true,
  // Ordered, so the lead time is sent too
  availability: 'order',
  leadTimeDays: 2,
  durationMinutes: null,
  durationMaxMinutes: null,
  // A campaign running whenever the test runs, so the campaign fields resolve
  campaignPrice: new Prisma.Decimal('79.00'),
  campaignStartsAt: new Date('2020-01-01T00:00:00Z'),
  campaignEndsAt: new Date('2099-01-01T00:00:00Z'),
  customFields: { note: 'Snabb' },
  entityId: 'e1',
  entityVariantId: 'ev1',
  serviceTemplate: template,
  entityVariant: { id: 'ev1', name: '128 GB', slug: '128-gb' },
  ...dates,
};
const linkedNode = {
  id: 'n2',
  name: 'Battery',
  slug: 'battery',
  title: 'Battery',
  shortDescription: 'New battery',
  descriptionHtml: '<p>Battery</p>',
  image: 'https://img/n2.png',
  seoTitle: 'Battery',
  seoDescription: 'New battery',
  isActive: true,
  isPrimary: true,
  isMenuItem: true,
  position: 1,
  nodeType: { key: nodeType.key, label: nodeType.label },
  nodeGroup: { name: 'Repairs', iconUrl: 'https://img/g.png', position: 1 },
};
const entity = {
  id: 'e1',
  name: 'iPhone',
  slug: 'iphone',
  image: 'https://img/e1.png',
  attributeValues: [
    {
      attributeValue: {
        label: 'A3090',
        position: 0,
        attribute: { key: 'model_numbers' },
      },
    },
  ],
  position: 3,
  entityTypeId: entityType.id,
  parentId: 'e0',
  entityType,
  parent: {
    id: 'e0',
    name: 'Apple',
    slug: 'apple',
    image: 'https://img/e0.png',
    entityType: { key: entityType.key, label: entityType.label },
  },
  children: [
    { id: 'e2', name: 'iPhone 15', slug: 'iphone-15', image: 'x', position: 1 },
  ],
  nodes: [linkedNode],
  services: [service],
  ...dates,
};
const node = {
  ...linkedNode,
  id: 'n1',
  imageAltText: 'Screen',
  parentId: 'n0',
  nodeTypeId: nodeType.id,
  entityId: entity.id,
  nodeGroupId: 'g1',
  entity,
  nodeGroup: { id: 'g1', ...linkedNode.nodeGroup },
  nodeType: { ...nodeType, description: 'A repair' },
  parent: { id: 'n0', name: 'Repairs', slug: 'repairs' },
  children: [{ id: 'n3', name: 'Glass', slug: 'glass', position: 1 }],
  ...dates,
};

const location = {
  id: 'l1',
  tenantId: 't1',
  name: 'PhoneNeed Odengatan',
  slug: 'stockholm-odengatan',
  street: 'Odengatan 27',
  district: 'Vasastan',
  postalCode: '113 51',
  city: 'Stockholm',
  country: 'SE',
  latitude: 59.345,
  longitude: 18.05,
  phone: '0736350983',
  email: 'support@phoneneed.se',
  openingHours: { monday: [{ opens: '10:00', closes: '18:00' }] },
  isActive: true,
  position: 1,
  ...dates,
};

const prisma = {
  entity: { findFirst: () => Promise.resolve(entity) },
  shopLocation: {
    findFirst: () => Promise.resolve(location),
    findMany: () => Promise.resolve([location]),
  },
  node: {
    findFirst: (args: { select?: unknown }) =>
      Promise.resolve(args.select ? { slug: node.slug, parentId: null } : node),
    findMany: () => Promise.resolve([linkedNode]),
  },
  service: {
    findFirst: () => Promise.resolve({ ...service, entity }),
    findMany: () => Promise.resolve([service]),
  },
  businessProfile: {
    findUnique: () =>
      Promise.resolve({
        name: 'PhoneNeed',
        website: 'https://phoneneed.se',
        email: 'info@phoneneed.se',
        phone: '08-123 456 78',
        bookingUrl: 'https://phoneneed.se/boka?r={service_slug}',
        locale: 'sv-SE',
      }),
  },
} as unknown as PrismaService;

describe('source fields offered in the mapping picker', () => {
  const loader = new SourceDataService(prisma);
  const resolver = new PathResolver();

  it.each(['entity', 'node', 'service', 'location'])(
    'every %s field resolves against the data it syncs with',
    async (resourceType) => {
      const data = await loader.load('t1', resourceType, 'id');
      const empty = [
        ...getSourceFields(resourceType),
        // The fixture entity has a model_numbers value
        ...attributeSourceFields(resourceType, [
          { key: 'model_numbers', name: 'Model numbers' },
        ]),
        // The fixture's linked node has this type
        ...entityPageSourceFields(resourceType, [nodeType]),
        // One from the template, one from the repair
        ...customFieldSourceFields(resourceType, [
          { key: 'symptoms', label: 'Symptoms', type: 'textList' },
          { key: 'note', label: 'Note', type: 'text' },
        ]),
      ]
        .map((field) => field.key)
        .filter((path) => {
          const value = resolver.resolve(data, path);
          return (
            value === undefined ||
            value === null ||
            (Array.isArray(value) && value.length === 0)
          );
        });
      expect(empty).toEqual([]);
    },
  );
});
