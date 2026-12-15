import { PrismaService } from '@app/shared';
import { ServiceImportService } from './service-import.service';
import type { ServiceEvents } from './service-events';
import type { CustomFieldService } from './custom-field.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const SERVICE_ID = '22222222-2222-4222-8222-222222222222';

// A service type's option row
const option = (
  id: string,
  label: string | null,
  fields: { isActive?: boolean } = {},
) => ({
  id,
  key: label?.toLowerCase() ?? null,
  label,
  position: 0,
  isActive: fields.isActive ?? true,
  warrantyMonths: null,
  durationMinutes: null,
  description: null,
});
const original = option('o-original', 'Original');
const premium = option('o-premium', 'Premium');
const retired = option('o-retired', 'Retired', { isActive: false });
const unnamed = option('o-battery', null);

const iphone15 = { id: 'e1', name: 'iPhone 15', slug: 'iphone-15' };

describe('ServiceImportService: CSV rows', () => {
  // The data of the nth create or update call
  const written = (mock: jest.Mock, call = 0) =>
    (mock.mock.calls as [{ data: Record<string, unknown> }][])[call][0].data;
  const existing = {
    id: SERVICE_ID,
    name: 'iPhone 15 Batteribyte',
    slug: 'iphone-15-batteribyte',
    isActive: false,
    entityId: 'e1',
    serviceTemplateId: 'tpl2',
    serviceOptionId: unnamed.id,
    entityVariantId: 'v1',
    price: null,
    campaignPrice: null,
    campaignStartsAt: null,
    campaignEndsAt: null,
    customFields: {},
  };
  const setup = ({
    options = [unnamed],
    entities = [iphone15],
    services = [] as (typeof existing)[],
  } = {}) => {
    const prisma = {
      serviceTemplate: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'tpl2', key: 'batteribyte', name: 'Batteribyte', options },
          ]),
      },
      entity: { findMany: jest.fn().mockResolvedValue(entities) },
      entityEntityVariant: {
        findMany: jest.fn().mockResolvedValue([
          {
            entityId: 'e1',
            entityVariant: { id: 'v1', name: 'Pro', slug: 'pro' },
          },
        ]),
      },
      service: {
        // The rows' services, or (with a select) the combinations taken
        findMany: jest.fn().mockResolvedValue(services),
        update: jest.fn(({ data }: { data: { name: string; slug: string } }) =>
          Promise.resolve({ ...existing, name: data.name, slug: data.slug }),
        ),
        create: jest.fn(
          ({
            data,
          }: {
            data: {
              name: string;
              slug: string;
              serviceOptionId: string;
              entityVariantId?: string | null;
            };
          }) =>
            Promise.resolve({
              id: `new-${data.slug}`,
              name: data.name,
              slug: data.slug,
              entityId: 'e1',
              serviceTemplateId: 'tpl2',
              serviceOptionId: data.serviceOptionId,
              entityVariantId: data.entityVariantId ?? null,
            }),
        ),
      },
    };
    const events = {
      publish: jest.fn().mockResolvedValue(undefined),
      publishBulk: jest.fn().mockResolvedValue(undefined),
    };
    const service = new ServiceImportService(
      prisma as unknown as PrismaService,
      events as unknown as ServiceEvents,
      {
        changeChecker: () => Promise.resolve(() => undefined),
      } as unknown as CustomFieldService,
    );
    return { service, prisma, events };
  };
  const row = {
    name: 'iPhone 15 Batteribyte',
    serviceTemplate: 'Batteribyte',
    entity: 'iPhone 15',
    // optionalNotNull keys are required in the parsed type; undefined = not in the file
    id: undefined,
    slug: undefined,
    isActive: undefined,
    availability: undefined,
    priceIsFrom: undefined,
    customFields: undefined,
  };

  it('keeps the columns a CSV file does not have (a price list)', async () => {
    const { service, prisma } = setup({ services: [existing] });
    await service.bulkImport(TENANT, { services: [{ ...row, price: 549 }] });
    const data = written(prisma.service.update);
    expect(data.price).toBe(549);
    // undefined is not written: the repair stays inactive, on its variant
    expect(data.isActive).toBeUndefined();
    expect(data.entityVariantId).toBeUndefined();
    expect(data.serviceOptionId).toBe(unnamed.id);
  });

  it('clears the entity variant only when the row says so', async () => {
    const { service, prisma } = setup({ services: [existing] });
    await service.bulkImport(TENANT, {
      services: [{ ...row, entityVariant: null }],
    });
    expect(written(prisma.service.update).entityVariantId).toBeNull();
  });

  it('creates with the defaults and the type’s only option when the file has no such column', async () => {
    const { service, prisma } = setup();
    await service.bulkImport(TENANT, { services: [row] });
    const data = written(prisma.service.create);
    expect(data.isActive).toBe(true);
    // A repair has no currency of its own: the shop's (business profile) applies
    expect(data).not.toHaveProperty('currency');
    expect(data.serviceOptionId).toBe(unnamed.id);
  });

  it('finds the option by id, name or key, and needs one for a type with several', async () => {
    const { service, prisma } = setup({
      options: [original, premium, retired],
    });
    const result = await service.bulkImport(TENANT, {
      services: [
        { ...row, slug: 'a', serviceVariant: 'PREMIUM' },
        { ...row, slug: 'b', serviceVariant: original.id },
        { ...row, slug: 'c' },
        { ...row, slug: 'd', serviceVariant: 'Retired' },
      ],
    });
    expect(written(prisma.service.create, 0).serviceOptionId).toBe(premium.id);
    expect(written(prisma.service.create, 1).serviceOptionId).toBe(original.id);
    expect(result.created).toBe(2);
    expect(result.errors.map((e) => e.error)).toEqual([
      'Service "iPhone 15 Batteribyte": Template "Batteribyte" has options; choose one of Original, Premium',
      'Service "iPhone 15 Batteribyte": Invalid service variant "Retired". Valid options: Original, Premium',
    ]);
    // Each error names its row in the request
    expect(result.errors.map((e) => e.row)).toEqual([3, 4]);
  });

  it('accepts only an entity variant of the row’s entity, by name or slug', async () => {
    const { service, prisma } = setup();
    const result = await service.bulkImport(TENANT, {
      services: [
        { ...row, slug: 'a', entityVariant: 'Max' },
        { ...row, slug: 'b', entityVariant: 'PRO' },
      ],
    });
    expect(result.errors.map((e) => e.error)).toEqual([
      'Service "iPhone 15 Batteribyte": Entity variant "Max" is not one of iPhone 15\'s variants',
    ]);
    expect(written(prisma.service.create).entityVariantId).toBe('v1');
  });

  it('updates the service with the row’s id, keeping its slug when the file has none', async () => {
    const { service, prisma } = setup({ services: [existing] });
    const result = await service.bulkImport(TENANT, {
      services: [
        { ...row, id: SERVICE_ID, name: 'iPhone 15 Batteribyte (ny)' },
        { ...row, id: '33333333-3333-4333-8333-333333333333' },
      ],
    });
    const data = written(prisma.service.update);
    expect(data.name).toBe('iPhone 15 Batteribyte (ny)');
    expect(data.slug).toBe(existing.slug);
    expect(result.errors.map((e) => e.error)).toEqual([
      'Service "iPhone 15 Batteribyte": No service with id 33333333-3333-4333-8333-333333333333',
    ]);
  });

  it('refuses a name several entities share, and finds them by slug', async () => {
    const se2020 = { id: 'e2', name: 'iPhone SE', slug: 'iphone-se-2020' };
    const se2022 = { id: 'e3', name: 'iPhone SE', slug: 'iphone-se-2022' };
    const { service, prisma } = setup({ entities: [se2020, se2022] });
    const result = await service.bulkImport(TENANT, {
      services: [
        { ...row, slug: 'a', entity: 'iphone se' },
        { ...row, slug: 'b', entity: 'iphone-se-2022' },
      ],
    });
    expect(result.errors.map((e) => e.error)).toEqual([
      'Service "iPhone 15 Batteribyte": Entity "iphone se" matches 2: iphone-se-2020, iphone-se-2022; use the slug or id',
    ]);
    expect(written(prisma.service.create).entityId).toBe('e3');
  });

  it('refuses a combination another service has, in the database or earlier in the file', async () => {
    const { service, prisma } = setup({ services: [existing] });
    const result = await service.bulkImport(TENANT, {
      services: [
        // existing's combination under another slug
        { ...row, slug: 'copy', entityVariant: 'Pro' },
        { ...row, name: 'Ny', slug: 'ny' },
        { ...row, name: 'Ny igen', slug: 'ny-igen' },
      ],
    });
    expect(result.errors.map((e) => e.error)).toEqual([
      'Service "iPhone 15 Batteribyte": "iPhone 15 Batteribyte" already exists for this entity, type, option and variant',
      'Service "Ny igen": "Ny" already exists for this entity, type, option and variant',
    ]);
    expect(prisma.service.create).toHaveBeenCalledTimes(1);
  });

  it('does not move a service matched only by slug to another entity', async () => {
    const other = { id: 'e9', name: 'iPhone 14', slug: 'iphone-14' };
    const { service, prisma } = setup({
      services: [existing],
      entities: [iphone15, other],
    });
    const result = await service.bulkImport(TENANT, {
      services: [{ ...row, slug: existing.slug, entity: 'iphone-14' }],
    });
    expect(result.errors.map((e) => e.error)).toEqual([
      `Service "iPhone 15 Batteribyte": Slug "${existing.slug}" is used by "${existing.name}" of another entity; give this row its own slug, or add the ID column to move that service`,
    ]);
    expect(prisma.service.update).not.toHaveBeenCalled();
  });

  it('refuses a slug another service has', async () => {
    const taken = { ...existing, id: 'other', name: 'Taken', slug: 'taken' };
    const { service, prisma } = setup({ services: [existing, taken] });
    const result = await service.bulkImport(TENANT, {
      services: [{ ...row, id: SERVICE_ID, slug: 'taken' }],
    });
    expect(result.errors.map((e) => e.error)).toEqual([
      'Service "iPhone 15 Batteribyte": Slug "taken" is used by "Taken"',
    ]);
    expect(prisma.service.update).not.toHaveBeenCalled();
  });

  it('reads what the rows refer to once, however many rows there are', async () => {
    const { service, prisma } = setup();
    await service.bulkImport(TENANT, {
      services: Array.from({ length: 5 }, (_, i) => ({
        ...row,
        name: `Repair ${i}`,
        slug: `repair-${i}`,
        serviceVariant: undefined,
      })),
    });
    expect(prisma.entity.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.serviceTemplate.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.entityEntityVariant.findMany).toHaveBeenCalledTimes(1);
    // The rows' services and the combinations taken
    expect(prisma.service.findMany).toHaveBeenCalledTimes(2);
  });
});
