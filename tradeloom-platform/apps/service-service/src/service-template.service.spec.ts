import { EventBusService, PrismaService } from '@app/shared';
import { ServiceTemplateService } from './service-template.service';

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
