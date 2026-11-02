import { BadRequestException, ConflictException } from '@nestjs/common';
import type { EventBusService, PrismaService } from '@app/shared';
import { CustomFieldService } from './custom-field.service';
import type { ServiceEvents } from './service-events';

const TENANT = '11111111-1111-4111-8111-111111111111';
const field = {
  id: 'cf1',
  tenantId: TENANT,
  key: 'symptoms',
  label: 'Symptoms',
  appliesTo: 'serviceTemplate',
  type: 'textList',
  position: 0,
};

const repairSnapshot = {
  entityId: 'e1',
  entityVariantId: null,
  serviceTemplateId: 't1',
  serviceOptionId: 'o1',
  name: 'Skärmbyte',
  slug: 'skarmbyte',
  sku: null,
  price: null,
  currency: 'SEK',
  image: null,
  isActive: true,
};
const repair = { id: 's1', ...repairSnapshot };

function setup({ templates = 1, services = 1 } = {}) {
  const prisma = {
    customField: {
      findFirst: jest.fn().mockResolvedValue(field),
      findMany: jest.fn().mockResolvedValue([field]),
      deleteMany: jest.fn(),
    },
    // usage counts, then the ids holding the key
    $queryRaw: jest.fn((strings: TemplateStringsArray) =>
      Promise.resolve(
        strings.join('').includes('count(*)')
          ? [
              {
                count: strings.join('').includes('"ServiceTemplate"')
                  ? templates
                  : services,
              },
            ]
          : [{ id: 'row' }],
      ),
    ),
    $executeRaw: jest.fn(),
    $transaction: jest.fn(),
    serviceTemplate: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          templates
            ? [{ id: 't1', customFields: { symptoms: ['a'], included: 'b' } }]
            : [],
        ),
    },
    service: {
      findMany: jest.fn().mockResolvedValue(services ? [repair] : []),
    },
  };
  const eventBus = { publishLookupChange: jest.fn() };
  const events = { publishBulk: jest.fn() };
  const service = new CustomFieldService(
    prisma as unknown as PrismaService,
    eventBus as unknown as EventBusService,
    events as unknown as ServiceEvents,
  );
  return { prisma, eventBus, events, service };
}

describe('CustomFieldService.delete', () => {
  it('refuses to clear values without cascade, naming how many', async () => {
    const { prisma, service } = setup({ templates: 2, services: 3 });
    await expect(service.delete(TENANT, 'cf1', false)).rejects.toThrow(
      new ConflictException(
        'Also clears its value on 2 repair types and 3 repairs. Delete with cascade=true to confirm.',
      ),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('deletes a field nobody uses without cascade', async () => {
    const { prisma, service } = setup({ templates: 0, services: 0 });
    await expect(service.delete(TENANT, 'cf1', false)).resolves.toEqual({
      success: true,
    });
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('re-syncs the repair types’ repairs and the repairs that held a value, after the delete', async () => {
    const { prisma, eventBus, events, service } = setup();
    await service.delete(TENANT, 'cf1', true);

    expect(prisma.serviceTemplate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, id: { in: ['row'] } },
      }),
    );
    expect(eventBus.publishLookupChange).toHaveBeenCalledWith(
      TENANT,
      'serviceTemplate',
      { id: 't1', customFields: { symptoms: ['a'], included: 'b' } },
      { customFields: { included: 'b' } },
    );
    expect(events.publishBulk).toHaveBeenCalledWith(
      TENANT,
      [],
      new Map([['s1', repairSnapshot]]),
    );
    expect(prisma.$transaction.mock.invocationCallOrder[0]).toBeLessThan(
      eventBus.publishLookupChange.mock.invocationCallOrder[0],
    );
  });
});

describe('CustomFieldService.applyChanges', () => {
  it('merges checked changes into the stored values', async () => {
    const { service } = setup();
    await expect(
      service.applyChanges(
        TENANT,
        { symptoms: ['a'] },
        { symptoms: ['b', 'c'] },
        'service',
      ),
    ).resolves.toEqual({ symptoms: ['b', 'c'] });
    await expect(
      service.applyChanges(TENANT, {}, undefined, 'service'),
    ).resolves.toBeUndefined();
  });

  it('is a 400 naming every problem', async () => {
    const { service } = setup();
    await expect(
      service.applyChanges(
        TENANT,
        {},
        { symptoms: 'one', colour: 'red' },
        'service',
      ),
    ).rejects.toThrow(
      new BadRequestException(
        "Custom field 'symptoms' takes a textList value; Unknown custom field 'colour'",
      ),
    );
  });
});
