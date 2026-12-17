import type { PrismaService } from '@app/shared';
import { EntityAttributeImportService } from './entity-attribute-import.service';

const TENANT = 't1';

const setup = () => {
  const tx = {
    entityAttribute: {
      aggregate: jest.fn().mockResolvedValue({ _max: { position: 4 } }),
      createMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([
        { id: 'a-new', key: 'device_category' },
        { id: 'a-color', key: 'color' },
      ]),
    },
    attributeValue: {
      groupBy: jest
        .fn()
        .mockResolvedValue([{ attributeId: 'a-color', _max: { position: 7 } }]),
      createMany: jest.fn(),
    },
  };
  const prisma = {
    entityAttribute: {
      findMany: jest.fn().mockResolvedValue([
        {
          key: 'color',
          name: 'Färg',
          values: [{ value: 'black', label: 'Black' }],
        },
      ]),
    },
    $transaction: jest.fn((write: (client: typeof tx) => Promise<void>) =>
      write(tx),
    ),
  };
  const service = new EntityAttributeImportService(
    prisma as unknown as PrismaService,
  );
  return { service, prisma, tx };
};

const rows = [
  { key: 'device_category', name: 'Enhetstyp', value: 'phone', label: 'mobil' },
  { key: 'device_category', value: 'tablet', label: 'surfplatta' },
  { key: 'color', label: 'Blue' },
];

describe('EntityAttributeImportService.import', () => {
  it('writes nothing on a dry run', async () => {
    const { service, prisma } = setup();
    const result = await service.import(TENANT, { rows, dryRun: true });
    expect(result).toMatchObject({
      createdAttributes: 1,
      createdValues: 3,
      errors: [],
      applied: false,
    });
    expect(prisma.entityAttribute.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, key: { in: ['device_category', 'color'] } },
      }),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('creates the attributes, then the values above the existing ones in file order', async () => {
    const { service, tx } = setup();
    const result = await service.import(TENANT, { rows, dryRun: false });
    expect(result.applied).toBe(true);
    expect(tx.entityAttribute.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenantId: TENANT,
          key: 'device_category',
          name: 'Enhetstyp',
          dataType: 'STRING',
          unit: null,
          isFilterable: true,
          singleValue: false,
          position: 5,
        },
      ],
    });
    expect(tx.attributeValue.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenantId: TENANT,
          attributeId: 'a-new',
          value: 'phone',
          label: 'mobil',
          position: 1,
        },
        {
          tenantId: TENANT,
          attributeId: 'a-new',
          value: 'tablet',
          label: 'surfplatta',
          position: 0,
        },
        {
          tenantId: TENANT,
          attributeId: 'a-color',
          value: 'blue',
          label: 'Blue',
          position: 8,
        },
      ],
    });
  });

  it('writes nothing when a row has an error', async () => {
    const { service, prisma } = setup();
    const result = await service.import(TENANT, {
      rows: [{ key: 'screen_size', label: '6.1' }],
      dryRun: false,
    });
    expect(result.applied).toBe(false);
    expect(result.errors).toEqual([
      { row: 1, error: 'The new attribute "screen_size" needs a name' },
    ]);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
