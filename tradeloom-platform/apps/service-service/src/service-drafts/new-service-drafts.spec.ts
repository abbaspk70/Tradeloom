import { BadRequestException } from '@nestjs/common';
import { ServiceDraftInputSchema, serviceCombinationKey } from '@app/shared';
import type { PrismaService } from '@app/shared';
import type { z } from 'zod';
import { checkServiceDrafts } from './service-draft-checks';
import { serviceDraftViews } from './service-draft-views';

const T = 't1';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const limits = { seoTitleMax: 70, seoDescriptionMax: 160 };

const ENTITY = id(1);
const OTHER_TENANT_ENTITY = id(2);
const TYPE = id(10);
const ORIGINAL = id(11);
const PREMIUM = id(12);
const OTHER_TYPE_OPTION = id(13);
const VARIANT = id(20);
const UNLINKED_VARIANT = id(21);

interface Existing {
  name: string;
  slug: string;
  entityId: string;
  serviceTemplateId: string;
  serviceOptionId: string;
  entityVariantId: string | null;
}

type Where = {
  tenantId: string;
  id?: { in: string[] };
  slug?: { in: string[] };
  OR?: Omit<Existing, 'name' | 'slug'>[];
};

/** The tenant's rows: one entity with one linked variant, one type with two options */
function setup(existing: Existing[] = []) {
  const entities = [
    {
      id: ENTITY,
      name: 'iPhone 17',
      entityVariants: [{ entityVariant: { id: VARIANT, name: '256 GB' } }],
    },
  ];
  const templates = [
    {
      id: TYPE,
      name: 'Skärmbyte',
      namePattern: null,
      options: [
        { id: ORIGINAL, label: 'Original' },
        { id: PREMIUM, label: 'Premium' },
      ],
    },
  ];
  const byIds =
    <R extends { id: string }>(rows: R[]) =>
    ({ where }: { where: Where }) =>
      Promise.resolve(
        where.tenantId === T
          ? rows.filter((row) => where.id?.in.includes(row.id))
          : [],
      );
  const services = ({ where }: { where: Where }) => {
    if (where.tenantId !== T) return Promise.resolve([]);
    if (where.slug) {
      return Promise.resolve(
        existing.filter((row) => where.slug?.in.includes(row.slug)),
      );
    }
    if (where.OR) {
      const keys = new Set(where.OR.map(serviceCombinationKey));
      return Promise.resolve(
        existing.filter((row) => keys.has(serviceCombinationKey(row))),
      );
    }
    return Promise.resolve([]);
  };
  return {
    entity: { findMany: jest.fn(byIds(entities)) },
    serviceTemplate: { findMany: jest.fn(byIds(templates)) },
    serviceOption: { findMany: jest.fn(() => Promise.resolve([])) },
    service: { findMany: jest.fn(services) },
  } as unknown as PrismaService;
}

type DraftRequest = z.input<typeof ServiceDraftInputSchema>;
const parse = (drafts: DraftRequest[]) =>
  drafts.map((draft) => ServiceDraftInputSchema.parse(draft));
const check = (
  prisma: PrismaService,
  incoming: DraftRequest[],
  customFields: Parameters<typeof checkServiceDrafts>[4] = () => undefined,
) => checkServiceDrafts(prisma, T, parse(incoming), limits, customFields);

const newService = (
  overrides: Partial<Extract<DraftRequest, { action: 'createService' }>> = {},
): DraftRequest => ({
  action: 'createService',
  entityId: ENTITY,
  serviceTemplateId: TYPE,
  serviceOptionId: ORIGINAL,
  fields: { price: 2499 },
  ...overrides,
});

describe('new service drafts', () => {
  it('accepts a new service keyed by its combination, with no updatedAt', async () => {
    const { errors, checked } = await check(setup(), [newService()]);
    expect(errors).toEqual([]);
    expect(checked).toEqual([
      {
        input: parse([newService()])[0],
        targetId: `${ENTITY}:${TYPE}:${ORIGINAL}:-`,
        baseUpdatedAt: null,
        warnings: [],
      },
    ]);
  });

  it('names the new service from its type’s pattern in the view', async () => {
    const views = await serviceDraftViews(
      setup(),
      T,
      parse([newService({ entityVariantId: VARIANT })]),
    );
    expect(views).toEqual([
      {
        target: 'iPhone 17 256 GB Skärmbyte Original',
        entityName: 'iPhone 17',
        serviceTypeName: 'Skärmbyte',
        optionLabel: 'Original',
        current: {},
      },
    ]);
  });

  it('refuses records outside the tenant, another type’s option and an unlinked variant', async () => {
    const { errors, checked } = await check(setup(), [
      newService({ entityId: OTHER_TENANT_ENTITY }),
      newService({ serviceOptionId: OTHER_TYPE_OPTION }),
      newService({ entityVariantId: UNLINKED_VARIANT }),
    ]);
    expect(checked).toEqual([]);
    expect(errors).toEqual([
      `draft 1 (createService): entity ${OTHER_TENANT_ENTITY} not found`,
      `draft 2 (createService): option ${OTHER_TYPE_OPTION} is not one of Skärmbyte's options`,
      `draft 3 (createService): entity variant ${UNLINKED_VARIANT} is not linked to iPhone 17`,
    ]);
  });

  it('refuses a combination an existing service has and a taken slug', async () => {
    const prisma = setup([
      {
        name: 'iPhone 17 Skärmbyte Original',
        slug: 'iphone-17-skarmbyte-original',
        entityId: ENTITY,
        serviceTemplateId: TYPE,
        serviceOptionId: ORIGINAL,
        entityVariantId: null,
      },
      {
        // Another combination, renamed so its slug is the new one's
        name: 'Old',
        slug: 'iphone-17-skarmbyte-premium',
        entityId: ENTITY,
        serviceTemplateId: TYPE,
        serviceOptionId: PREMIUM,
        entityVariantId: VARIANT,
      },
    ]);
    const { errors } = await check(prisma, [
      newService(),
      newService({ serviceOptionId: PREMIUM }),
    ]);
    expect(errors).toEqual([
      expect.stringMatching(
        /^draft 1 \(createService\): "iPhone 17 Skärmbyte Original" already exists.*; the slug "iphone-17-skarmbyte-original"/,
      ),
      'draft 2 (createService): the slug "iphone-17-skarmbyte-premium" (from the name "iPhone 17 Skärmbyte Premium") is taken by another service',
    ]);
  });

  it('refuses the same combination twice in a request', async () => {
    const { errors } = await check(setup(), [newService(), newService()]);
    expect(errors).toEqual([
      expect.stringContaining(
        'draft 2 (createService): the request has another draft for this record',
      ),
    ]);
  });

  it('checks the campaign and custom fields, and warns about no price and switched off', async () => {
    const customFields = jest.fn(() => {
      throw new BadRequestException('Unknown custom field: colour');
    });
    const { errors } = await check(
      setup(),
      [
        newService({
          fields: {
            price: 1000,
            campaignPrice: 1200,
            customFields: { colour: 'x' },
          },
        }),
      ],
      customFields,
    );
    expect(customFields).toHaveBeenCalledWith({}, { colour: 'x' }, 'service');
    expect(errors[0]).toMatch(/campaign/i);
    expect(errors[0]).toContain('Unknown custom field: colour');

    const { checked } = await check(setup(), [
      newService({ fields: { isActive: false } }),
    ]);
    expect(checked[0].warnings).toEqual([
      'No price: not offered in the store until one is set',
      'Created switched off: not in the store',
    ]);
  });
});
