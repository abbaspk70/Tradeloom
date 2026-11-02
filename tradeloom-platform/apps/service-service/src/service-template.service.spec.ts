import { EventBusService, PrismaService } from '@app/shared';
import { ServiceTemplateService } from './service-template.service';
import type { CustomFieldService } from './custom-field.service';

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
            variantKey: null,
            name: 'Glasbyte',
            slug: `glasbyte-${i}`,
            sku: null,
            price: null,
            currency: 'SEK',
            image: null,
            isActive: true,
          })),
        ),
      },
    };
    const eventBus = { announceCascade: jest.fn() };
    return {
      prisma,
      eventBus,
      service: new ServiceTemplateService(
        prisma as unknown as PrismaService,
        eventBus as unknown as EventBusService,
        {
          applyChanges: () => Promise.resolve(undefined),
        } as unknown as CustomFieldService,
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
    );

    // b first: b 2, a 1, c 0
    await service.reorder(TENANT, { templateIds: ['b', 'a', 'c'] });

    expect(eventBus.publishLookupChange.mock.calls).toEqual([
      [TENANT, 'serviceTemplate', { id: 'a', position: 2 }, { position: 1 }],
      [TENANT, 'serviceTemplate', { id: 'b', position: 1 }, { position: 2 }],
      [TENANT, 'serviceTemplate', { id: 'c', position: 0 }, { position: 0 }],
    ]);
  });

  it('publishes a template that an import updated, with the row before and after', async () => {
    const before = { id: 'st1', slug: 'battery', name: 'Battery', ui: {} };
    const after = { ...before, name: 'Batteribyte' };
    const prisma = {
      serviceTemplate: {
        aggregate: jest.fn().mockResolvedValue({ _max: { position: 0 } }),
        findUnique: jest.fn().mockResolvedValue(before),
        update: jest.fn().mockResolvedValue(after),
      },
    };
    const eventBus = { publishLookupChange: jest.fn() };
    const service = new ServiceTemplateService(
      prisma as unknown as PrismaService,
      eventBus as unknown as EventBusService,
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
    );

    const result = await service.bulkImport(TENANT, {
      templates: [
        {
          key: 'battery',
          slug: 'battery',
          name: 'Batteribyte',
          isActive: true,
          isPrimary: false,
          hasVariants: false,
          customFields: undefined,
          faq: undefined,
        },
      ],
    });

    expect(result.updated).toBe(1);
    expect(eventBus.publishLookupChange).toHaveBeenCalledWith(
      TENANT,
      'serviceTemplate',
      before,
      after,
    );
  });
});
