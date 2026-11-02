import { ConflictException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import { ServiceImportService } from './service-import.service';
import type { ServiceEvents } from './service-events';
import type { CustomFieldService } from './custom-field.service';
import type { ServiceIntegrity } from './service-integrity';

const TENANT = '11111111-1111-4111-8111-111111111111';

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

const integrityStub = () => ({
  resolveOption: jest.fn(),
  assertVariantOfEntity: jest.fn().mockResolvedValue(undefined),
  assertCombinationFree: jest.fn().mockResolvedValue(undefined),
});

describe('ServiceImportService.generate', () => {
  const setup = () => {
    const prisma = {
      entity: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'e1',
            name: 'iPhone 15',
            entityVariants: [{ entityVariant: { id: 'v1', name: 'Pro' } }],
          },
        ]),
      },
      serviceTemplate: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'tpl1',
            name: 'Skärmbyte',
            options: [original, premium, retired],
          },
          { id: 'tpl2', name: 'Batteribyte', options: [unnamed] },
        ]),
      },
    };
    const service = new ServiceImportService(
      prisma as unknown as PrismaService,
      {} as ServiceEvents,
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
      integrityStub() as unknown as ServiceIntegrity,
    );
    const created: string[] = [];
    const internals = service as unknown as {
      createGeneratedService: (
        tenantId: string,
        entity: unknown,
        template: { name: string },
        option: { key: string | null },
        entityVariantId?: string,
      ) => Promise<void>;
    };
    // Records template/option key/entity variant of each service it would create
    const record = (fail?: string) =>
      jest.fn(
        (
          _t: string,
          _e: unknown,
          template: { name: string },
          option: { key: string | null },
          entityVariantId?: string,
        ) => {
          const key = `${template.name}/${option.key ?? '-'}/${entityVariantId ?? '-'}`;
          if (key === fail) {
            return Promise.reject(
              new ConflictException(
                'Service with slug "iphone-15-pro-skarmbyte-original" already exists',
              ),
            );
          }
          created.push(key);
          return Promise.resolve();
        },
      );
    return { service, internals, created, record, prisma };
  };

  it('creates every other combination when one already exists', async () => {
    const { service, internals, created, record } = setup();
    internals.createGeneratedService = record('Skärmbyte/original/v1');

    const result = await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      optionSelections: { tpl1: [original.id, premium.id] },
      entityVariantSelections: { e1: ['v1'] },
      price: 799,
      currency: 'SEK',
    });

    expect(created).toEqual(['Skärmbyte/premium/v1', 'Batteribyte/-/v1']);
    expect(result).toEqual({
      created: 2,
      errors: [
        'Entity "iPhone 15" + Template "Skärmbyte": Service with slug "iphone-15-pro-skarmbyte-original" already exists',
      ],
    });
  });

  it("uses only the type's own active options, and needs no choice for a type with one", async () => {
    const { service, internals, created, record } = setup();
    internals.createGeneratedService = record();

    await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      // Batteribyte's option and an inactive one are not Skärmbyte's to choose
      optionSelections: { tpl1: [premium.id, retired.id, unnamed.id] },
      currency: 'SEK',
    });

    expect(created).toEqual(['Skärmbyte/premium/-', 'Batteribyte/-/-']);
  });

  it('only links entity variants of the entity itself, reporting the others', async () => {
    const { service, internals, created, record } = setup();
    internals.createGeneratedService = record();

    // 'other-tenant' is not linked to e1 (it could belong to another tenant)
    const mixed = await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      optionSelections: { tpl1: [original.id] },
      entityVariantSelections: { e1: ['v1', 'other-tenant'] },
      currency: 'SEK',
    });
    expect(created).toEqual(['Skärmbyte/original/v1', 'Batteribyte/-/v1']);
    expect(mixed.errors).toEqual([
      'Entity "iPhone 15": 1 selected entity variant(s) not linked to it',
    ]);

    // None of the chosen variants is linked: nothing, not a service without one
    created.length = 0;
    const foreign = await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      optionSelections: { tpl1: [original.id] },
      entityVariantSelections: { e1: ['other-tenant'] },
      currency: 'SEK',
    });
    expect(created).toEqual([]);
    expect(foreign.created).toBe(0);
  });

  it('reads the entity variant links of the tenant only', async () => {
    const { service, internals, prisma } = setup();
    internals.createGeneratedService = jest.fn(() => Promise.resolve());
    await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      optionSelections: { tpl1: [original.id] },
      currency: 'SEK',
    });
    expect(prisma.entity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['e1'] }, tenantId: TENANT },
        include: {
          entityVariants: {
            where: { tenantId: TENANT },
            include: { entityVariant: true },
          },
        },
      }),
    );
  });

  it('reports a template with several options but none selected, and skips it', async () => {
    const { service, internals, created, record } = setup();
    internals.createGeneratedService = record();

    const result = await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      currency: 'SEK',
    });

    expect(created).toEqual(['Batteribyte/-/-']);
    expect(result.errors).toEqual([
      'Template "Skärmbyte" has variants but no variant options selected',
    ]);
  });
});

describe('ServiceImportService: CSV rows and generated services', () => {
  // The data of the first create or update call
  const written = (mock: jest.Mock) =>
    (mock.mock.calls as [{ data: Record<string, unknown> }][])[0][0].data;
  const existing = {
    id: 's1',
    slug: 'iphone-15-batteribyte',
    isActive: false,
    currency: 'EUR',
    serviceTemplateId: 'tpl2',
    serviceOptionId: unnamed.id,
    entityVariantId: 'v1',
    price: null,
    campaignPrice: null,
    campaignStartsAt: null,
    campaignEndsAt: null,
    customFields: {},
  };
  const setup = (options = [unnamed]) => {
    const prisma = {
      serviceTemplate: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'tpl2', name: 'Batteribyte' }),
      },
      serviceOption: { findMany: jest.fn().mockResolvedValue(options) },
      entity: {
        findFirst: jest.fn().mockResolvedValue({ id: 'e1', name: 'iPhone 15' }),
      },
      entityEntityVariant: { findFirst: jest.fn() },
      service: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockResolvedValue({ id: 'new' }),
      },
    };
    const events = {
      publish: jest.fn().mockResolvedValue(undefined),
      publishBulk: jest.fn().mockResolvedValue(undefined),
    };
    const integrity = integrityStub();
    const service = new ServiceImportService(
      prisma as unknown as PrismaService,
      events as unknown as ServiceEvents,
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
      integrity as unknown as ServiceIntegrity,
    );
    return { service, prisma, integrity };
  };
  const row = {
    name: 'iPhone 15 Batteribyte',
    serviceTemplate: 'Batteribyte',
    entity: 'iPhone 15',
    // optionalNotNull keys are required in the parsed type; undefined = not in the file
    slug: undefined,
    currency: undefined,
    isActive: undefined,
    availability: undefined,
    customFields: undefined,
  };

  it('keeps the columns a CSV file does not have (a price list)', async () => {
    const { service, prisma } = setup();
    prisma.service.findUnique.mockResolvedValue(existing);
    await service.bulkImport(TENANT, { services: [{ ...row, price: 549 }] });
    const data = written(prisma.service.update);
    expect(data.price).toBe(549);
    // undefined is not written: the repair stays inactive, in EUR, on its variant
    expect(data.isActive).toBeUndefined();
    expect(data.currency).toBeUndefined();
    expect(data.entityVariant).toBeUndefined();
    expect(data.serviceOption).toEqual({ connect: { id: unnamed.id } });
  });

  it('clears the entity variant only when the row says so', async () => {
    const { service, prisma } = setup();
    prisma.service.findUnique.mockResolvedValue(existing);
    await service.bulkImport(TENANT, {
      services: [{ ...row, entityVariant: null }],
    });
    expect(written(prisma.service.update).entityVariant).toEqual({
      disconnect: true,
    });
  });

  it('creates with the defaults and the type’s only option when the file has no such column', async () => {
    const { service, prisma } = setup();
    prisma.service.findUnique.mockResolvedValue(null);
    await service.bulkImport(TENANT, { services: [row] });
    const data = written(prisma.service.create);
    expect(data.isActive).toBe(true);
    expect(data.currency).toBe('SEK');
    expect(data.serviceOption).toEqual({ connect: { id: unnamed.id } });
  });

  it('finds the option by name or key, and needs one for a type with several', async () => {
    const { service, prisma } = setup([original, premium, retired]);
    prisma.service.findUnique.mockResolvedValue(null);
    const result = await service.bulkImport(TENANT, {
      services: [
        { ...row, slug: 'a', serviceVariant: 'PREMIUM' },
        { ...row, slug: 'b' },
        { ...row, slug: 'c', serviceVariant: 'Retired' },
      ],
    });
    expect(written(prisma.service.create).serviceOption).toEqual({
      connect: { id: premium.id },
    });
    expect(result.created).toBe(1);
    expect(result.errors).toEqual([
      'Service "iPhone 15 Batteribyte": Template "Batteribyte" has options; choose one of Original, Premium',
      'Service "iPhone 15 Batteribyte": Invalid service variant "Retired". Valid options: Original, Premium',
    ]);
  });

  it('accepts only an entity variant of the row’s entity', async () => {
    const { service, prisma } = setup();
    prisma.entityEntityVariant.findFirst.mockResolvedValue(null);
    const result = await service.bulkImport(TENANT, {
      services: [{ ...row, entityVariant: 'Max' }],
    });
    expect(prisma.entityEntityVariant.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: TENANT,
          entityId: 'e1',
          entityVariant: { name: { equals: 'Max', mode: 'insensitive' } },
        },
      }),
    );
    expect(result.errors).toEqual([
      'Service "iPhone 15 Batteribyte": Entity variant "Max" is not one of iPhone 15\'s variants',
    ]);
  });

  it('generates without a price as not priced, never 0, and checks the combination', async () => {
    const { service, prisma, integrity } = setup();
    prisma.service.findUnique.mockResolvedValue(null);
    const internals = service as unknown as {
      createGeneratedService: (
        tenantId: string,
        entity: unknown,
        template: unknown,
        option: unknown,
        entityVariantId?: string,
        price?: number | null,
      ) => Promise<unknown>;
    };
    await internals.createGeneratedService(
      TENANT,
      { id: 'e1', name: 'iPhone 15', entityVariants: [] },
      { id: 'tpl2', name: 'Batteribyte' },
      unnamed,
      undefined,
      null,
    );
    const data = written(prisma.service.create);
    expect(data.price).toBeNull();
    // An unnamed option adds nothing to the name
    expect(data.name).toBe('iPhone 15 Batteribyte');
    expect(integrity.assertCombinationFree).toHaveBeenCalledWith(TENANT, {
      entityId: 'e1',
      serviceTemplateId: 'tpl2',
      serviceOptionId: unnamed.id,
      entityVariantId: null,
    });
  });
});
