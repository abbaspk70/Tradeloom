import type { PrismaService } from '@app/shared';
import { EntityImportService, rowAwaitsCopy } from './entity-import.service';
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
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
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
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      // No one-value attribute holds two values (refuseSeveralValues)
      findMany: jest.fn().mockResolvedValue([]),
    },
    tradeInBasePrice: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    entityEntityVariant: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    service: { count: jest.fn().mockResolvedValue(0) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(
    (write: (tx: typeof prisma) => Promise<unknown>) => write(prisma),
  );
  const events = { publishBulk: jest.fn().mockResolvedValue(undefined) };
  const entities = {
    getNextPosition: jest.fn().mockResolvedValue(0),
    queueImageUpload: jest.fn(),
    releaseImages: jest.fn(),
    // The tenant's own images (isTenantImage): the test account's
    ownImage: () => (url: string) =>
      url.startsWith('https://res.cloudinary.com/demo/'),
  };
  const service = new EntityImportService(
    prisma as unknown as PrismaService,
    events as unknown as EntityEvents,
    entities as unknown as EntityService,
  );
  const run = (rows: object[]) =>
    service.bulkImport(TENANT, { entities: rows } as never);
  return { prisma, events, entities, run };
}

const CLOUDINARY =
  'https://res.cloudinary.com/demo/image/upload/v1/t/entities/apple.jpg';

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

  it('syncs every written entity at once and copies a new image address in the background', async () => {
    const { prisma, events, entities, run } = setup();
    await run([
      // Another site's image: copied to Cloudinary, written back later
      { name: 'Apple', slug: 'apple', image: 'https://shop.example/apple.jpg' },
      // A Cloudinary address is stored as is
      { name: 'iPhone 15', slug: 'iphone-15', image: CLOUDINARY },
      // A new entity with another site's image: created without one, then copied
      { name: 'Pixel 9', image: 'https://shop.example/pixel.jpg' },
    ]);

    expect(prisma.entity.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'apple' },
      data: { name: 'Apple' },
    });
    expect(prisma.entity.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'iphone-15' },
      data: { name: 'iPhone 15', image: CLOUDINARY },
    });
    expect(prisma.entity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ slug: 'pixel-9', image: null }) as object,
    });
    // The image iPhone 15's row replaced is released once every row is written
    expect(entities.releaseImages).toHaveBeenCalledTimes(1);
    expect(entities.releaseImages).toHaveBeenCalledWith(
      TENANT,
      expect.any(Array),
      [CLOUDINARY],
    );
    expect(entities.queueImageUpload.mock.calls).toEqual([
      [
        TENANT,
        { id: 'apple', slug: 'apple', name: 'Apple' },
        'https://shop.example/apple.jpg',
        null,
      ],
      [
        TENANT,
        { id: 'new-1', slug: 'pixel-9', name: 'Pixel 9' },
        'https://shop.example/pixel.jpg',
        null,
      ],
    ]);
    // No entity waits for its image to sync the rest of the row
    const [, created, updated] = events.publishBulk.mock.calls[0] as [
      string,
      Array<{ id: string }>,
      Array<{ id: string }>,
    ];
    expect(created.map((e) => e.id)).toEqual(['new-1']);
    // Apple's row only brings an image to copy: the write-back is its one sync
    expect(updated.map((e) => e.id)).toEqual(['iphone-15']);
  });

  it('syncs a row with an image to copy at once when it changes something else', async () => {
    const { events, run } = setup();
    await run([
      { name: 'Apple Inc', slug: 'apple', image: 'https://shop.example/a.jpg' },
    ]);
    const [, , updated] = events.publishBulk.mock.calls[0] as [
      string,
      unknown,
      Array<{ id: string }>,
    ];
    expect(updated.map((e) => e.id)).toEqual(['apple']);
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

  it('replaces the values of the attributes a row names, creating missing values', async () => {
    const { prisma, run } = setup();
    const result = await run([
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
    expect(result.errors).toEqual([]);
    // Only the color values: the entity's other attributes keep theirs; the entity is
    // marked edited
    expect(prisma.entity.updateMany).toHaveBeenCalledWith({
      where: { id: 'iphone-15', tenantId: TENANT },
      data: { updatedAt: expect.any(Date) as unknown },
    });
    expect(prisma.entityAttributeValue.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        entityId: 'iphone-15',
        attributeValue: { attributeId: { in: ['a1'] } },
      },
    });
    expect(prisma.entityAttributeValue.createMany).toHaveBeenCalledWith({
      data: [
        { entityId: 'iphone-15', attributeValueId: 'av1', tenantId: TENANT },
        { entityId: 'iphone-15', attributeValueId: 'av-new', tenantId: TENANT },
      ],
    });
    // Sizes the row leaves out are checked for trade-in prices first
    expect(prisma.tradeInBasePrice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            {
              attributeValue: { attributeId: { in: ['a1'] } },
              attributeValueId: { notIn: ['av1', 'av-new'] },
            },
            {
              tenantId: TENANT,
              entityId: 'iphone-15',
              attributeValueId: { not: null },
            },
          ],
        },
      }),
    );
  });

  it('refuses a row taking away a size with a trade-in price', async () => {
    const { prisma, run } = setup();
    prisma.tradeInBasePrice.findMany.mockResolvedValue([
      { attributeValue: { label: '256 GB' } },
    ]);
    const result = await run([
      { name: 'iPhone 15', slug: 'iphone-15', attributes: { color: '' } },
    ]);
    expect(result.errors).toEqual([
      {
        row: 1,
        error: expect.stringContaining('trade-in prices for 256 GB') as unknown,
      },
    ]);
    expect(prisma.entityAttributeValue.deleteMany).not.toHaveBeenCalled();
  });

  it('clears an attribute named with an empty list', async () => {
    const { prisma, run } = setup();
    await run([
      { name: 'iPhone 15', slug: 'iphone-15', attributes: { color: '' } },
    ]);
    expect(prisma.entityAttributeValue.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        entityId: 'iphone-15',
        attributeValue: { attributeId: { in: ['a1'] } },
      },
    });
    expect(prisma.entityAttributeValue.createMany).toHaveBeenCalledWith({
      data: [],
    });
  });
});

describe('rowAwaitsCopy', () => {
  const previous = {
    parentId: 'apple',
    entityTypeId: 't1',
    name: 'iPhone 15',
    slug: 'iphone-15',
    image: null,
    imageAltText: null,
    position: 0,
    attributes: {},
  };
  const written = {
    name: 'iPhone 15',
    imageAltText: null,
    parentId: 'apple',
    entityTypeId: 't1',
  };

  it('waits when the row changes nothing but the image', () => {
    expect(rowAwaitsCopy(previous, written, {})).toBe(true);
  });

  it('syncs at once a row that changes another column', () => {
    expect(
      rowAwaitsCopy(previous, { ...written, name: 'iPhone 15 (2023)' }, {}),
    ).toBe(false);
    expect(
      rowAwaitsCopy(previous, { ...written, imageAltText: 'Front' }, {}),
    ).toBe(false);
    expect(rowAwaitsCopy(previous, { ...written, parentId: null }, {})).toBe(
      false,
    );
    expect(
      rowAwaitsCopy(previous, { ...written, entityTypeId: null }, {}),
    ).toBe(false);
  });

  it('syncs at once a row that sets attributes or variants, or a new entity', () => {
    expect(
      rowAwaitsCopy(previous, written, { attributes: { color: 'Svart' } }),
    ).toBe(false);
    expect(rowAwaitsCopy(previous, written, { variants: 'Pro' })).toBe(false);
    expect(rowAwaitsCopy(undefined, written, {})).toBe(false);
  });
});
