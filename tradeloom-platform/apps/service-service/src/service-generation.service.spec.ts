import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@app/shared';
import { ServiceGenerationService } from './service-generation.service';
import type { ServiceEvents } from './service-events';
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

describe('ServiceGenerationService.generate', () => {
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
    const service = new ServiceGenerationService(
      prisma as unknown as PrismaService,
      {} as ServiceEvents,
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

describe("ServiceGenerationService: names from the type's pattern", () => {
  // The data of the first create call
  const written = (mock: jest.Mock) =>
    (mock.mock.calls as [{ data: Record<string, unknown> }][])[0][0].data;
  const setup = () => {
    const prisma = {
      service: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'new' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const events = {
      publish: jest.fn().mockResolvedValue(undefined),
      publishBulk: jest.fn().mockResolvedValue(undefined),
    };
    const integrity = integrityStub();
    const service = new ServiceGenerationService(
      prisma as unknown as PrismaService,
      events as unknown as ServiceEvents,
      integrity as unknown as ServiceIntegrity,
    );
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
    return { service, internals, prisma, events, integrity };
  };
  const device = {
    id: 'e1',
    name: 'iPhone 15',
    entityVariants: [{ entityVariant: { id: 'v1', name: 'Pro' } }],
  };

  it('generates without a price as not priced, never 0, and checks the combination', async () => {
    const { internals, prisma, integrity } = setup();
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

  it("names a generated service from its type's pattern", async () => {
    const { internals, prisma } = setup();
    await internals.createGeneratedService(
      TENANT,
      device,
      {
        id: 'tpl1',
        name: 'Skärmbyte',
        namePattern: 'Laga {entity_name} – {template_name} ({variant_name})',
      },
      original,
      'v1',
      999,
    );
    expect(written(prisma.service.create)).toMatchObject({
      name: 'Laga iPhone 15 – Skärmbyte (Original)',
      slug: 'laga-iphone-15-skarmbyte-original',
    });
  });
});

describe('ServiceGenerationService.rename', () => {
  // A service as the rename reads it
  const row = (
    id: string,
    name: string,
    slug: string,
    label: string | null,
  ) => ({
    id,
    name,
    slug,
    entityId: 'e1',
    entityVariantId: null,
    serviceTemplateId: 'tpl1',
    serviceOptionId: `o-${id}`,
    sku: null,
    price: null,
    campaignPrice: null,
    campaignStartsAt: null,
    campaignEndsAt: null,
    currency: 'SEK',
    image: null,
    isActive: true,
    entity: { name: 'iPhone 15 Pro' },
    entityVariant: null,
    serviceTemplate: { name: 'Skärmbyte', namePattern: null },
    serviceOption: { label },
  });
  const setup = (rows: ReturnType<typeof row>[]) => {
    const prisma = {
      service: {
        findMany: jest.fn().mockResolvedValue(rows),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const events = { publishBulk: jest.fn().mockResolvedValue(undefined) };
    const service = new ServiceGenerationService(
      prisma as unknown as PrismaService,
      events as unknown as ServiceEvents,
      integrityStub() as unknown as ServiceIntegrity,
    );
    return { service, prisma, events };
  };
  // A device renamed "iPhone 15" → "iPhone 15 Pro": one name is stale, one current
  const rows = [
    row(
      's1',
      'iPhone 15 Skärmbyte Original',
      'iphone-15-skarmbyte-original',
      'Original',
    ),
    row('s2', 'iPhone 15 Pro Skärmbyte', 'iphone-15-pro-skarmbyte', null),
  ];

  it('previews only the names the pattern changes, in the tenant and scope', async () => {
    const { service, prisma } = setup(rows);
    const preview = await service.renamePreview(TENANT, {
      entityId: 'e1',
      slugs: false,
    });
    expect(prisma.service.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: TENANT, entityId: 'e1' } }),
    );
    expect(preview).toEqual({
      total: 1,
      changes: [
        {
          id: 's1',
          name: 'iPhone 15 Skärmbyte Original',
          newName: 'iPhone 15 Pro Skärmbyte Original',
          slug: 'iphone-15-skarmbyte-original',
          // Slugs (store URLs) stay unless asked
          newSlug: 'iphone-15-skarmbyte-original',
        },
      ],
    });
  });

  it('renames with slugs when asked, publishing each with its row before', async () => {
    const { service, prisma, events } = setup(rows);
    const result = await service.rename(TENANT, {
      serviceTemplateId: 'tpl1',
      slugs: true,
    });
    expect(result).toEqual({ renamed: 1, skipped: [] });
    expect(prisma.service.updateMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, id: 's1' },
      data: {
        name: 'iPhone 15 Pro Skärmbyte Original',
        slug: 'iphone-15-pro-skarmbyte-original',
      },
    });
    const [, created, before] = events.publishBulk.mock.calls[0] as [
      string,
      string[],
      Map<string, { serviceOptionId: string }>,
    ];
    expect([created, [...before.keys()]]).toEqual([[], ['s1']]);
  });

  it('skips a service whose new slug another service has, and renames the rest', async () => {
    const { service, prisma } = setup([
      rows[0],
      row(
        's3',
        'iPhone 15 Skärmbyte Premium',
        'iphone-15-skarmbyte-premium',
        'Premium',
      ),
    ]);
    prisma.service.updateMany
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      )
      .mockResolvedValueOnce({ count: 1 });
    const result = await service.rename(TENANT, {
      serviceTemplateId: 'tpl1',
      slugs: true,
    });
    expect(result).toEqual({
      renamed: 1,
      skipped: [
        'iPhone 15 Skärmbyte Original: another service has the slug "iphone-15-pro-skarmbyte-original"',
      ],
    });
  });
});
