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

/** The tenant: Apple › iPhone › iPhone 16, attributes colour (Black) and storage (256 GB) */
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
    id: id(3),
    name: 'iPhone 16',
    slug: 'iphone-16',
    parentId: IPHONE,
    entityTypeId: DEVICE,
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
  function setup(drafts: DraftRequest[]) {
    const rows = parse(drafts).map((payload, position) => ({
      id: `d${position}`,
      position,
      action: payload.action,
      targetId: payload.entity.name,
      payload,
      status: 'pending',
    }));
    const prisma = {
      ...prismaStub(),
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
    };
    const attributeService = {
      createValue: jest.fn(
        (_tenantId: string, attributeId: string, dto: { value: string }) =>
          Promise.resolve({ id: `${attributeId}-${dto.value}` }),
      ),
    };
    const valueService = {
      setEntityAttributes: jest.fn().mockResolvedValue([]),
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
