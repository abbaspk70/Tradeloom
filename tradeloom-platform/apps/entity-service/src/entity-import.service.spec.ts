import type { PrismaService } from '@app/shared';
import { EntityImportService } from './entity-import.service';
import type { EntityEvents } from './entity-events';
import type { EntityService } from './entity.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

const entity = (id: string, name: string, parentId: string | null = null) => ({
  id,
  slug: id,
  name,
  parentId,
  entityTypeId: null,
  image: null,
  position: 0,
  attributeValues: [],
});

function setup() {
  let created = 0;
  const prisma = {
    entity: {
      // apple ← iphone-15
      findMany: jest
        .fn()
        .mockResolvedValue([
          entity('apple', 'Apple'),
          entity('iphone-15', 'iPhone 15', 'apple'),
        ]),
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: object }) =>
          Promise.resolve({ ...entity(where.id, where.id), ...data }),
      ),
      create: jest.fn(({ data }: { data: object }) =>
        Promise.resolve({ ...data, id: `new-${++created}` }),
      ),
    },
    entityType: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 't1', key: 'device', label: 'Enhet' }]),
    },
    entityVariant: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'v1', name: 'Pro', slug: 'pro' }]),
    },
    entityAttribute: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: 'a1', key: 'color', values: [{ id: 'av1', label: 'Svart' }] },
        ]),
    },
    attributeValue: {
      findMany: jest.fn().mockResolvedValue([{ position: 0 }]),
      create: jest.fn().mockResolvedValue({ id: 'av-new' }),
    },
    entityAttributeValue: {
      deleteMany: jest.fn().mockReturnValue('delete-op'),
      createMany: jest.fn().mockReturnValue('create-op'),
    },
    $transaction: jest.fn().mockResolvedValue([]),
  };
  const events = { publishBulk: jest.fn().mockResolvedValue(undefined) };
  const entities = {
    getNextPosition: jest.fn().mockResolvedValue(0),
    queueImageUpload: jest.fn(),
  };
  const service = new EntityImportService(
    prisma as unknown as PrismaService,
    events as unknown as EntityEvents,
    entities as unknown as EntityService,
  );
  const run = (rows: object[]) =>
    service.bulkImport(TENANT, { entities: rows } as never);
  return { prisma, events, run };
}

describe('EntityImportService.bulkImport', () => {
  it('reads every lookup of the caller’s tenant only', async () => {
    const { prisma, run } = setup();
    await run([]);
    for (const model of [
      prisma.entity,
      prisma.entityType,
      prisma.entityVariant,
      prisma.entityAttribute,
    ]) {
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: TENANT } }),
      );
    }
  });

  it('creates rows in the tenant with parent and type matched by slug, name or key', async () => {
    const { prisma, run } = setup();
    const result = await run([
      { name: 'iPhone 16', parentName: 'Apple', entityType: 'device' },
      { name: 'iPhone 16 Pro', parentName: 'iphone-16' },
    ]);
    expect(result).toEqual({ created: 2, updated: 0, errors: [] });
    expect(prisma.entity.create.mock.calls.map(([args]) => args)).toEqual([
      {
        data: expect.objectContaining({
          tenantId: TENANT,
          slug: 'iphone-16',
          parentId: 'apple',
          entityTypeId: 't1',
        }) as unknown,
      },
      // The parent created by the row above
      {
        data: expect.objectContaining({
          slug: 'iphone-16-pro',
          parentId: 'new-1',
        }) as unknown,
      },
    ]);
  });

  it('refuses to move an entity under itself or its descendant', async () => {
    const { prisma, run } = setup();
    const result = await run([
      { name: 'Apple', slug: 'apple', parentName: 'iPhone 15' },
      { name: 'Apple', slug: 'apple', parentName: 'apple' },
    ]);
    expect(result.errors).toEqual([
      {
        row: 1,
        error: 'Parent "iPhone 15" is this entity or one of its descendants',
      },
      {
        row: 2,
        error: 'Parent "apple" is this entity or one of its descendants',
      },
    ]);
    expect(prisma.entity.update).not.toHaveBeenCalled();
  });

  it('reports an unknown variant or attribute with its row', async () => {
    const { run } = setup();
    const result = await run([
      { name: 'X', variants: 'Pro, Max' },
      { name: 'Y', attributes: { size: 'L' } },
    ]);
    expect(result.errors).toEqual([
      { row: 1, error: expect.stringContaining('Max') as unknown },
      { row: 2, error: "Attribute 'size' not found" },
    ]);
  });

  it('replaces an entity’s attribute values in one transaction, creating missing values', async () => {
    const { prisma, run } = setup();
    await run([
      {
        name: 'iPhone 15',
        slug: 'iphone-15',
        attributes: { color: 'Svart, Vit' },
      },
    ]);
    expect(prisma.attributeValue.create).toHaveBeenCalledWith({
      data: {
        value: 'vit',
        label: 'Vit',
        position: 1,
        attributeId: 'a1',
        tenantId: TENANT,
      },
    });
    expect(prisma.entityAttributeValue.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, entityId: 'iphone-15' },
    });
    expect(prisma.entityAttributeValue.createMany).toHaveBeenCalledWith({
      data: [
        { entityId: 'iphone-15', attributeValueId: 'av1', tenantId: TENANT },
        { entityId: 'iphone-15', attributeValueId: 'av-new', tenantId: TENANT },
      ],
    });
    expect(prisma.$transaction).toHaveBeenCalledWith([
      'delete-op',
      'create-op',
    ]);
  });
});
