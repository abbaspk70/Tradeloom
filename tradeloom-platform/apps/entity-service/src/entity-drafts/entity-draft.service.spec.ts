import { ConflictException } from '@nestjs/common';
import { EntityDraftInputSchema } from '@app/shared';
import type { PrismaService } from '@app/shared';
import type { z } from 'zod';
import type { EntityService } from '../entity.service';
import type { EntityAttributeService } from '../entity-attribute.service';
import type { EntityAttributeValueService } from '../entity-attribute-value.service';
import { checkEntityDrafts } from './entity-draft-checks';
import { EntityDraftService } from './entity-draft.service';

const T = 't1';
const SET = 'set1';
const SEEN = '2026-12-09T10:00:00.000Z';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const APPLE = id(1);
const IPHONE = id(2);
const DEVICE = id(10);
const SERIES = id(11);
const COLOR = id(20);
const STORAGE = id(21);
const BLACK = id(30);
const GB256 = id(31);
const IPHONE16 = id(3);
const EDITED = new Date('2026-12-14T09:00:00.000Z');
const PHOTO = 'https://res.cloudinary.com/x/iphone-16.png';

/**
 * The tenant: Apple › iPhone › iPhone 16 (colour Black), attributes colour (Black) and
 * storage (256 GB)
 */
const entities = [
  {
    id: APPLE,
    name: 'Apple',
    slug: 'apple',
    parentId: null,
    entityTypeId: null,
  },
  {
    id: IPHONE,
    name: 'iPhone',
    slug: 'iphone',
    parentId: APPLE,
    entityTypeId: SERIES,
  },
  {
    id: IPHONE16,
    name: 'iPhone 16',
    slug: 'iphone-16',
    parentId: IPHONE,
    entityTypeId: DEVICE,
    image: PHOTO,
    imageAltText: null,
    updatedAt: EDITED,
    // Black now; no storage
    attributeValues: [
      { attributeValue: { label: 'Black', position: 0, attributeId: COLOR } },
    ],
  },
];
const types = [
  { id: DEVICE, label: 'Device' },
  { id: SERIES, label: 'Series' },
];
const attributes = [
  {
    id: COLOR,
    key: 'color',
    name: 'Color',
    values: [{ id: BLACK, value: 'black', label: 'Black' }],
  },
  {
    id: STORAGE,
    key: 'storage',
    name: 'Storage',
    values: [{ id: GB256, value: '256-gb', label: '256 GB' }],
  },
  {
    id: id(97),
    key: 'device_category',
    name: 'Enhetstyp',
    singleValue: true,
    values: [{ id: id(96), value: 'smartphone', label: 'Smartphone' }],
  },
];

type Where = {
  tenantId: string;
  id?: { in: string[] };
  slug?: { in: string[] };
  parentId?: { in: string[] };
};

function prismaStub() {
  const ofTenant = (where: Where) => where.tenantId === T;
  return {
    entity: {
      findMany: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(
          !ofTenant(where)
            ? []
            : entities.filter(
                (row) =>
                  (!where.id || where.id.in.includes(row.id)) &&
                  (!where.slug || where.slug.in.includes(row.slug)) &&
                  (!where.parentId ||
                    (row.parentId !== null &&
                      where.parentId.in.includes(row.parentId))),
              ),
        ),
      ),
    },
    entityType: {
      findMany: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(
          ofTenant(where)
            ? types.filter((row) => where.id?.in.includes(row.id))
            : [],
        ),
      ),
    },
    entityAttribute: {
      findMany: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(ofTenant(where) ? attributes : []),
      ),
    },
  };
}

type DraftRequest = z.input<typeof EntityDraftInputSchema>;
const parse = (drafts: DraftRequest[]) =>
  drafts.map((draft) => EntityDraftInputSchema.parse(draft));
const newEntity = (
  name: string,
  overrides: Partial<
    Extract<DraftRequest, { action: 'createEntity' }>['entity']
  > = {},
  attributeLabels: Record<string, string[]> = {},
): DraftRequest => ({
  action: 'createEntity',
  entity: {
    name,
    parentId: IPHONE,
    entityTypeId: DEVICE,
    image: 'https://res.cloudinary.com/x/image.png',
    ...overrides,
  },
  attributes: attributeLabels,
});
const imageUpdate = (
  entityId: string,
  changes: {
    image?: string;
    imageAltText?: string | null;
    attributes?: Record<string, string[]>;
  },
): DraftRequest => ({ action: 'updateEntity', entityId, changes });
const check = (drafts: DraftRequest[]) =>
  checkEntityDrafts(prismaStub() as unknown as PrismaService, T, parse(drafts));

describe('checkEntityDrafts', () => {
  it('accepts a new entity keyed by its slug, new attribute values as a warning', async () => {
    const { errors, checked } = await check([
      newEntity(
        'iPhone 17',
        {},
        { color: ['black', 'Cosmic Orange'], storage: ['256 GB'] },
      ),
    ]);
    expect(errors).toEqual([]);
    expect(checked).toEqual([
      {
        input: parse([
          newEntity(
            'iPhone 17',
            {},
            { color: ['black', 'Cosmic Orange'], storage: ['256 GB'] },
          ),
        ])[0],
        targetId: 'iphone-17',
        baseUpdatedAt: null,
        warnings: ['Creates new values: Color Cosmic Orange'],
      },
    ]);
  });

  it('refuses a missing parent, type and attribute, a taken slug and a slug twice', async () => {
    const { errors, checked } = await check([
      newEntity('iPhone 16'),
      newEntity('iPhone 18', { parentId: id(99) }),
      newEntity('iPhone 19', { entityTypeId: id(98) }),
      newEntity('iPhone 20', {}, { size: ['6.1'] }),
      newEntity('iPhone 21'),
      newEntity('iPhone 21'),
    ]);
    expect(checked.map((draft) => draft.targetId)).toEqual(['iphone-21']);
    expect(errors).toEqual([
      'draft 1 (iPhone 16): the slug "iphone-16" is taken by the entity "iPhone 16"',
      `draft 2 (iPhone 18): parent ${id(99)} not found`,
      `draft 3 (iPhone 19): entity type ${id(98)} not found`,
      'draft 4 (iPhone 20): attribute "size" not found (drafts never create attributes)',
      'draft 6 (iPhone 21): the request has another draft with the slug "iphone-21"; one per entity',
    ]);
  });

  it('warns about no image and a type the parent has no other child of', async () => {
    const { checked } = await check([
      newEntity('iPhone Air', { image: null, entityTypeId: SERIES }),
    ]);
    expect(checked[0].warnings).toEqual([
      'No image: the store shows none until one is set',
      'iPhone has no other Series',
    ]);
  });

  it("accepts an existing entity's new image, keyed by its id with its updatedAt", async () => {
    const { errors, checked } = await check([
      imageUpdate(IPHONE16, {
        image: 'https://www.apple.com/iphone-16.jpg',
        imageAltText: 'iPhone 16 i svart',
      }),
    ]);
    expect(errors).toEqual([]);
    expect(checked).toEqual([
      expect.objectContaining({
        targetId: IPHONE16,
        baseUpdatedAt: EDITED,
        warnings: [],
      }),
    ]);
  });

  it('refuses an entity not in the tenant, one twice and an empty change; warns about the same image', async () => {
    const { errors, checked } = await check([
      imageUpdate(id(99), { image: 'https://example.com/a.jpg' }),
      imageUpdate(IPHONE16, { image: PHOTO }),
      imageUpdate(IPHONE16, { imageAltText: 'Svart' }),
    ]);
    expect(errors).toEqual([
      `draft 1: entity ${id(99)} not found`,
      'draft 3: the request has another draft for this entity; one per entity',
    ]);
    expect(checked[0].warnings).toEqual([
      'The image is the one the entity has now',
    ]);
    expect(() => parse([imageUpdate(IPHONE16, {})])).toThrow(
      'Name at least one change',
    );
    expect(() =>
      parse([
        {
          action: 'updateEntity',
          entityId: IPHONE16,
          changes: { name: 'X' },
        } as never,
      ]),
    ).toThrow();
    const other = await checkEntityDrafts(
      prismaStub() as unknown as PrismaService,
      'other',
      parse([imageUpdate(IPHONE16, { image: 'https://example.com/a.jpg' })]),
    );
    expect(other.errors).toEqual([`draft 1: entity ${IPHONE16} not found`]);
  });

  it("drafts an existing entity's attribute values: filling one says nothing, replacing or removing one warns", async () => {
    const fill = await check([
      imageUpdate(IPHONE16, { attributes: { storage: ['256 GB'] } }),
    ]);
    expect(fill.errors).toEqual([]);
    expect(fill.checked[0].warnings).toEqual([]);

    const replace = await check([
      imageUpdate(IPHONE16, { attributes: { color: ['Black', 'White'] } }),
    ]);
    expect(replace.checked[0].warnings).toEqual([
      'Creates new values: Color White',
      'Replaces Color (now Black)',
    ]);

    const same = await check([
      imageUpdate(IPHONE16, { attributes: { color: ['black'] } }),
    ]);
    expect(same.checked[0].warnings).toEqual([
      'Color: the values the entity has now',
    ]);

    const remove = await check([
      imageUpdate(IPHONE16, { attributes: { color: [] } }),
    ]);
    expect(remove.checked[0].warnings).toEqual(['Removes Color (now Black)']);

    const unknown = await check([
      imageUpdate(IPHONE16, { attributes: { screen_type: ['OLED'] } }),
    ]);
    expect(unknown.errors).toEqual([
      'draft 1: attribute "screen_type" not found (drafts never create attributes)',
    ]);
    expect(() => parse([imageUpdate(IPHONE16, { attributes: {} })])).toThrow(
      'Name at least one change',
    );
  });

  it('refuses two values for a one-value attribute', async () => {
    const two = await check([
      imageUpdate(IPHONE16, {
        attributes: { device_category: ['Smartphone', 'Tablet'] },
      }),
    ]);
    expect(two.errors).toEqual([
      'draft 1: attribute "device_category" takes one value per entity (drafted: Smartphone, Tablet)',
    ]);
    const one = await check([
      imageUpdate(IPHONE16, {
        attributes: { device_category: ['Smartphone'] },
      }),
    ]);
    expect(one.errors).toEqual([]);
  });

  it('finds nothing of another tenant', async () => {
    const { errors } = await checkEntityDrafts(
      prismaStub() as unknown as PrismaService,
      'other',
      parse([newEntity('iPhone 17', {}, { color: ['Black'] })]),
    );
    expect(errors[0]).toContain(`parent ${IPHONE} not found`);
    expect(errors[0]).toContain(`entity type ${DEVICE} not found`);
    expect(errors[0]).toContain('attribute "color" not found');
  });
});

describe('EntityDraftService.approve', () => {
  function setup(drafts: DraftRequest[], baseUpdatedAt: Date | null = null) {
    const rows = parse(drafts).map((payload, position) => ({
      id: `d${position}`,
      position,
      action: payload.action,
      targetId:
        payload.action === 'createEntity'
          ? payload.entity.name
          : payload.entityId,
      payload,
      baseUpdatedAt,
      status: 'pending',
    }));
    const stub = prismaStub();
    const prisma = {
      ...stub,
      entity: {
        ...stub.entity,
        findFirst: jest.fn(
          ({ where }: { where: { id: string; tenantId: string } }) =>
            Promise.resolve(
              entities.find(
                (row) => where.tenantId === T && row.id === where.id,
              ) ?? null,
            ),
        ),
      },
      entityChangeSet: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: SET, drafts: [] }),
      },
      entityDraft: {
        updateMany: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue(rows),
      },
    };
    let created = 0;
    const entityService = {
      create: jest.fn((_tenantId: string, dto: { name: string }) => {
        if (dto.name === 'Taken') {
          return Promise.reject(
            new ConflictException("Entity with slug 'taken' already exists"),
          );
        }
        created += 1;
        return Promise.resolve({ id: `new-${created}` });
      }),
      update: jest.fn((_tenantId: string, entityId: string) =>
        Promise.resolve({ id: entityId }),
      ),
    };
    const attributeService = {
      createValue: jest.fn(
        (_tenantId: string, attributeId: string, dto: { value: string }) =>
          Promise.resolve({ id: `${attributeId}-${dto.value}` }),
      ),
    };
    const valueService = {
      setEntityAttributes: jest.fn().mockResolvedValue([]),
      replaceEntityAttributes: jest.fn().mockResolvedValue(undefined),
    };
    const service = new EntityDraftService(
      prisma as unknown as PrismaService,
      entityService as unknown as EntityService,
      attributeService as unknown as EntityAttributeService,
      valueService as unknown as EntityAttributeValueService,
    );
    const savedOf = (draftId: string) =>
      (
        prisma.entityDraft.update.mock.calls as [
          { where: { id: string }; data: Record<string, unknown> },
        ][]
      ).find(([args]) => args.where.id === draftId)?.[0].data;
    return {
      prisma,
      entityService,
      attributeService,
      valueService,
      service,
      savedOf,
    };
  }
  const approve = (service: EntityDraftService) =>
    service.approve(T, SET, 'admin', {
      excludeDraftIds: [],
      seenUpdatedAt: SEEN,
    });

  it('creates new values, the entity, then links its values, and keeps the new id on the draft', async () => {
    const { entityService, attributeService, valueService, service, savedOf } =
      setup([
        newEntity(
          'iPhone 17',
          {},
          { color: ['Black', 'Cosmic Orange'], storage: ['256 GB'] },
        ),
      ]);
    await approve(service);
    expect(attributeService.createValue).toHaveBeenCalledWith(T, COLOR, {
      value: 'cosmic-orange',
      label: 'Cosmic Orange',
    });
    expect(entityService.create).toHaveBeenCalledWith(
      T,
      expect.objectContaining({
        name: 'iPhone 17',
        parentId: IPHONE,
        entityTypeId: DEVICE,
      }),
    );
    expect(valueService.setEntityAttributes).toHaveBeenCalledWith(T, 'new-1', [
      BLACK,
      `${COLOR}-cosmic-orange`,
      GB256,
    ]);
    expect(savedOf('d0')).toMatchObject({
      status: 'applied',
      entityId: 'new-1',
    });
  });

  it('stops at a failure; entities created before it stay', async () => {
    const { prisma, entityService, service, savedOf } = setup([
      newEntity('iPhone 17'),
      newEntity('Taken'),
      newEntity('iPhone 18'),
    ]);
    await approve(service);
    expect(entityService.create).toHaveBeenCalledTimes(2);
    expect(savedOf('d0')).toMatchObject({
      status: 'applied',
      entityId: 'new-1',
    });
    expect(savedOf('d1')).toEqual({
      status: 'failed',
      error: "Entity with slug 'taken' already exists",
    });
    expect(savedOf('d2')).toBeUndefined();
    expect(prisma.entityChangeSet.update).toHaveBeenCalledWith({
      where: { id: SET },
      data: {
        status: 'failed',
        error: "Stopped at draft 2: Entity with slug 'taken' already exists",
      },
    });
  });

  it("changes an existing entity's image through the screens' update", async () => {
    const { entityService, service, savedOf } = setup(
      [imageUpdate(IPHONE16, { image: 'https://www.apple.com/iphone-16.jpg' })],
      EDITED,
    );
    await approve(service);
    expect(entityService.update).toHaveBeenCalledWith(T, IPHONE16, {
      image: 'https://www.apple.com/iphone-16.jpg',
    });
    expect(entityService.create).not.toHaveBeenCalled();
    expect(savedOf('d0')).toMatchObject({
      status: 'applied',
      entityId: IPHONE16,
    });
  });

  it("replaces the drafted attributes' values (new labels created first), then the image; others kept", async () => {
    const both = setup(
      [
        imageUpdate(IPHONE16, {
          image: 'https://www.apple.com/iphone-16.jpg',
          attributes: { color: ['White'], storage: ['256 GB'] },
        }),
      ],
      EDITED,
    );
    await approve(both.service);
    expect(both.attributeService.createValue).toHaveBeenCalledWith(T, COLOR, {
      value: 'white',
      label: 'White',
    });
    expect(both.valueService.replaceEntityAttributes).toHaveBeenCalledWith(
      T,
      IPHONE16,
      [COLOR, STORAGE],
      [`${COLOR}-white`, GB256],
    );
    expect(both.entityService.update).toHaveBeenCalledWith(T, IPHONE16, {
      image: 'https://www.apple.com/iphone-16.jpg',
    });
    expect(both.savedOf('d0')).toMatchObject({ status: 'applied' });

    const only = setup(
      [imageUpdate(IPHONE16, { attributes: { color: [] } })],
      EDITED,
    );
    await approve(only.service);
    expect(only.valueService.replaceEntityAttributes).toHaveBeenCalledWith(
      T,
      IPHONE16,
      [COLOR],
      [],
    );
    expect(only.entityService.update).not.toHaveBeenCalled();
    expect(only.valueService.setEntityAttributes).not.toHaveBeenCalled();
  });

  it('skips an entity edited since drafting and goes on; a deleted one stops the set', async () => {
    const stale = setup(
      [
        imageUpdate(IPHONE16, { imageAltText: 'Svart' }),
        newEntity('iPhone 17'),
      ],
      new Date('2026-12-13T09:00:00.000Z'),
    );
    await approve(stale.service);
    expect(stale.entityService.update).not.toHaveBeenCalled();
    expect(stale.savedOf('d0')).toMatchObject({
      status: 'stale',
      error: 'The entity was edited after this draft was made',
    });
    expect(stale.savedOf('d1')).toMatchObject({ status: 'applied' });

    const gone = setup(
      [imageUpdate(id(99), { imageAltText: 'Svart' })],
      EDITED,
    );
    await approve(gone.service);
    expect(gone.savedOf('d0')).toEqual({
      status: 'failed',
      error: 'The entity no longer exists',
    });
  });

  it('is claimed once, at the version the approver saw, in the tenant', async () => {
    const { prisma, service } = setup([newEntity('iPhone 17')]);
    prisma.entityChangeSet.updateMany.mockResolvedValue({ count: 0 });
    prisma.entityChangeSet.findFirst.mockResolvedValue({ status: 'applied' });
    await expect(approve(service)).rejects.toThrow('The change set is applied');
    expect(prisma.entityChangeSet.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: SET,
          tenantId: T,
          status: 'pending',
          updatedAt: new Date(SEEN),
        },
      }),
    );
  });
});
