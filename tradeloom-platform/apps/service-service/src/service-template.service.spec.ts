import { EventBusService, PrismaService } from '@app/shared';
import { ServiceTemplateService } from './service-template.service';
import type { CustomFieldService } from './custom-field.service';
import { ServiceOptionWriter } from './service-options';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('ServiceTemplateService.delete', () => {
  const setup = (services: number) => {
    const prisma = {
      serviceTemplate: {
        findFirst: jest.fn().mockResolvedValue({ id: 't1', tenantId: TENANT }),
        delete: jest.fn().mockResolvedValue({}),
      },
      service: {
        count: jest.fn().mockResolvedValue(services),
        findMany: jest.fn().mockResolvedValue(
          Array.from({ length: services }, (_, i) => ({
            id: `s${i}`,
            entityId: `device${i}`,
            entityVariantId: null,
            serviceTemplateId: 't1',
            serviceOptionId: 'o1',
            name: 'Glasbyte',
            slug: `glasbyte-${i}`,
            sku: null,
            price: null,
            isActive: true,
          })),
        ),
      },
    };
    const eventBus = { announceCascade: jest.fn(), noteForChat: jest.fn() };
    return {
      prisma,
      eventBus,
      service: new ServiceTemplateService(
        prisma as unknown as PrismaService,
        eventBus as unknown as EventBusService,
        {
          applyChanges: () => Promise.resolve(undefined),
        } as unknown as CustomFieldService,
        new ServiceOptionWriter(),
      ),
    };
  };

  it('refuses to delete a template with services until confirmed', async () => {
    const { prisma, eventBus, service } = setup(165);
    await expect(service.deleteImpact(TENANT, 't1')).resolves.toMatchObject({
      services: 165,
    });
    await expect(service.delete(TENANT, 't1', false)).rejects.toThrow(
      'Also deletes 165 services',
    );
    expect(prisma.serviceTemplate.delete).not.toHaveBeenCalled();
    expect(eventBus.announceCascade).not.toHaveBeenCalled();
    await service.delete(TENANT, 't1', true);
    expect(prisma.serviceTemplate.delete).toHaveBeenCalled();
    // Every removed repair is announced as it was, so its page goes too
    const [, cause, effects] = eventBus.announceCascade.mock.calls[0] as [
      string,
      string,
      { services: { id: string; previous: { entityId: string } }[] },
    ];
    expect(cause).toBe('serviceTemplate:t1');
    // Its FAQ leaves the chat's knowledge
    expect(eventBus.noteForChat).toHaveBeenCalledWith(
      TENANT,
      'service_template',
      't1',
    );
    expect(effects.services).toHaveLength(165);
    expect(effects.services[0]).toMatchObject({
      id: 's0',
      previous: { entityId: 'device0' },
    });
  });

  it('deletes an unused template at once', async () => {
    const { prisma, service } = setup(0);
    await service.delete(TENANT, 't1', false);
    expect(prisma.serviceTemplate.delete).toHaveBeenCalled();
  });
});

describe('ServiceTemplateService lookup changes', () => {
  it('publishes the templates whose position a reorder changed', async () => {
    const prisma = {
      serviceTemplate: {
        // Before: a at 2, b at 1, c at 0
        findMany: jest.fn().mockResolvedValue([
          { id: 'a', position: 2 },
          { id: 'b', position: 1 },
          { id: 'c', position: 0 },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const eventBus = { publishLookupChange: jest.fn() };
    const service = new ServiceTemplateService(
      prisma as unknown as PrismaService,
      eventBus as unknown as EventBusService,
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
      new ServiceOptionWriter(),
    );

    // b first: b 2, a 1, c 0
    await service.reorder(TENANT, { templateIds: ['b', 'a', 'c'] });

    expect(eventBus.publishLookupChange.mock.calls).toEqual([
      [TENANT, 'serviceTemplate', { id: 'a', position: 2 }, { position: 1 }],
      [TENANT, 'serviceTemplate', { id: 'b', position: 1 }, { position: 2 }],
      [TENANT, 'serviceTemplate', { id: 'c', position: 0 }, { position: 0 }],
    ]);
  });

  // An option row of a template
  const option = (id: string, key: string | null, label: string | null) => ({
    id,
    key,
    label,
    position: 0,
    isActive: true,
    warrantyMonths: null,
    durationMinutes: null,
    description: null,
  });
  // A prisma stub whose transaction runs on itself
  const prismaWith = (
    before: Record<string, unknown>,
    after: Record<string, unknown>,
  ) => {
    const prisma = {
      serviceTemplate: {
        aggregate: jest.fn().mockResolvedValue({ _max: { position: 0 } }),
        findFirst: jest.fn().mockResolvedValue(before),
        findUnique: jest.fn().mockResolvedValue(before),
        update: jest.fn().mockResolvedValue(after),
        findUniqueOrThrow: jest.fn().mockResolvedValue(after),
      },
      serviceOption: {
        findMany: jest.fn().mockResolvedValue(before.options),
        create: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      service: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn(
        (run: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
          run(prisma),
      ),
    };
    return prisma;
  };
  const serviceWith = (prisma: unknown) => {
    const eventBus = { publishLookupChange: jest.fn() };
    const service = new ServiceTemplateService(
      prisma as PrismaService,
      eventBus as unknown as EventBusService,
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
      new ServiceOptionWriter(),
    );
    return { service, eventBus };
  };

  it('publishes a template that an import updated, with the row before and after', async () => {
    const unnamed = [option('o1', null, null)];
    const before = {
      id: 'st1',
      slug: 'battery',
      name: 'Battery',
      iconUrl: null,
      optionsLabel: null,
      options: unnamed,
    };
    const after = { ...before, name: 'Batteribyte' };
    const prisma = prismaWith(before, after);
    const { service, eventBus } = serviceWith(prisma);

    const result = await service.bulkImport(TENANT, {
      templates: [
        {
          key: 'battery',
          slug: 'battery',
          name: 'Batteribyte',
          isActive: undefined,
          customFields: undefined,
          faq: undefined,
        },
      ],
    });

    expect(result.updated).toBe(1);
    // A file without those columns keeps them
    const [{ data }] = prisma.serviceTemplate.update.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(data).not.toHaveProperty('isActive');
    expect(data).not.toHaveProperty('description');
    expect(data).not.toHaveProperty('iconUrl');
    const columns = { hasVariants: false, variantSchema: null };
    expect(eventBus.publishLookupChange).toHaveBeenCalledWith(
      TENANT,
      'serviceTemplate',
      { ...before, ...columns },
      { ...after, ...columns },
    );
  });

  it('publishes an option edit as a change of the options sync data sends', async () => {
    const before = {
      id: 'st1',
      name: 'Skärmbyte',
      customFields: {},
      optionsLabel: null,
      options: [option('o1', null, null)],
    };
    const after = {
      ...before,
      options: [option('o1', 'original', 'Original')],
    };
    const prisma = prismaWith(before, after);
    const { service, eventBus } = serviceWith(prisma);

    await service.update(TENANT, 'st1', {
      options: [{ id: 'o1', label: 'Original', isActive: undefined }],
      faq: undefined,
      customFields: undefined,
      isActive: undefined,
      key: undefined,
      slug: undefined,
      name: undefined,
    });

    expect(prisma.serviceOption.updateMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, id: 'o1' },
      data: { key: 'original', label: 'Original', position: 0 },
    });
    const [, , published, now] = eventBus.publishLookupChange.mock.calls[0] as [
      string,
      string,
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect([published.hasVariants, published.variantSchema]).toEqual([
      false,
      null,
    ]);
    expect([now.hasVariants, now.variantSchema]).toEqual([
      true,
      {
        options: [
          { key: 'original', label: 'Original', position: 0, active: true },
        ],
      },
    ]);
  });

  it('saves the icon as iconUrl and publishes it as iconUrl', async () => {
    const before = {
      id: 'st1',
      name: 'Skärmbyte',
      customFields: {},
      iconUrl: 'https://cdn.example/old.svg',
      optionsLabel: null,
      options: [option('o1', null, null)],
    };
    const after = { ...before, iconUrl: 'https://cdn.example/new.svg' };
    const prisma = prismaWith(before, after);
    const { service, eventBus } = serviceWith(prisma);

    await service.update(TENANT, 'st1', {
      iconUrl: 'https://cdn.example/new.svg',
      faq: undefined,
      customFields: undefined,
      isActive: undefined,
      key: undefined,
      slug: undefined,
      name: undefined,
      options: undefined,
    });

    const [{ data }] = prisma.serviceTemplate.update.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(data.iconUrl).toBe('https://cdn.example/new.svg');
    expect(data).not.toHaveProperty('ui');
    const [, , published, now] = eventBus.publishLookupChange.mock.calls[0] as [
      string,
      string,
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(published.iconUrl).toBe('https://cdn.example/old.svg');
    expect(now.iconUrl).toBe('https://cdn.example/new.svg');
  });
});
