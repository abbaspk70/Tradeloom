import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ServiceDraftInputSchema } from '@app/shared';
import type { PrismaService } from '@app/shared';
import type { z } from 'zod';
import { checkServiceDrafts } from './service-draft-checks';

const T = 't1';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = new Date('2026-12-08T10:00:00Z');
const limits = { seoTitleMax: 70, seoDescriptionMax: 160 };

const service = (n: number, overrides: Record<string, unknown> = {}) => ({
  id: id(n),
  sku: null as string | null,
  price: new Prisma.Decimal(1000),
  campaignPrice: null,
  campaignStartsAt: null,
  campaignEndsAt: null,
  isActive: true,
  customFields: {},
  updatedAt: at,
  ...overrides,
});

function setup(rows: {
  services?: ReturnType<typeof service>[];
  templates?: { id: string; customFields: object; updatedAt: Date }[];
  options?: { id: string; updatedAt: Date }[];
}) {
  // Each lookup answers only the tenant's rows among the ids asked for
  const lookup =
    <R extends { id: string }>(found: R[]) =>
    ({ where }: { where: { tenantId: string; id: { in: string[] } } }) =>
      Promise.resolve(
        where.tenantId === T
          ? found.filter((row) => where.id.in.includes(row.id))
          : [],
      );
  return {
    service: { findMany: jest.fn(lookup(rows.services ?? [])) },
    serviceTemplate: { findMany: jest.fn(lookup(rows.templates ?? [])) },
    serviceOption: { findMany: jest.fn(lookup(rows.options ?? [])) },
  } as unknown as PrismaService;
}

type DraftRequest = z.input<typeof ServiceDraftInputSchema>;
const parse = (drafts: DraftRequest[]) =>
  drafts.map((draft) => ServiceDraftInputSchema.parse(draft));

const noCustomFieldProblems = () => undefined;
const check = (
  prisma: PrismaService,
  incoming: DraftRequest[],
  customFields: Parameters<
    typeof checkServiceDrafts
  >[4] = noCustomFieldProblems,
) => checkServiceDrafts(prisma, T, parse(incoming), limits, customFields);

const priceDraft = (n: number, price: number | null): DraftRequest => ({
  action: 'updateService',
  serviceId: id(n),
  changes: { price },
});

describe('checkServiceDrafts', () => {
  it('accepts a price change and keeps the record’s updatedAt', async () => {
    const { errors, checked } = await check(setup({ services: [service(1)] }), [
      priceDraft(1, 1100),
    ]);
    expect(errors).toEqual([]);
    expect(checked).toEqual([
      {
        input: parse([priceDraft(1, 1100)])[0],
        targetId: id(1),
        baseUpdatedAt: at,
        warnings: [],
      },
    ]);
  });

  it('refuses records that are not the tenant’s', async () => {
    const { errors } = await check(setup({}), [
      priceDraft(9, 100),
      {
        action: 'updateServiceType',
        serviceTemplateId: id(8),
        changes: { warrantyMonths: 12 },
      },
      {
        action: 'updateServiceOption',
        serviceOptionId: id(7),
        changes: { description: 'Original' },
      },
    ]);
    expect(errors).toEqual([
      `draft 1 (updateService): service ${id(9)} not found`,
      `draft 2 (updateServiceType): service type ${id(8)} not found`,
      `draft 3 (updateServiceOption): option ${id(7)} not found`,
    ]);
  });

  it('allows one draft per record in a request', async () => {
    const prisma = setup({ services: [service(1), service(2)] });
    const { errors } = await check(prisma, [
      priceDraft(1, 900),
      priceDraft(2, 900),
      priceDraft(2, 950),
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^draft 3 .*one draft per record/);
  });

  it('checks the campaign with the values the service keeps', async () => {
    const prisma = setup({
      services: [
        service(1, { campaignPrice: new Prisma.Decimal(800) }),
        service(2, { campaignStartsAt: new Date('2026-12-20T00:00:00Z') }),
      ],
    });
    const { errors } = await check(prisma, [
      // The price drops below the stored campaign price
      priceDraft(1, 700),
      {
        action: 'updateService',
        serviceId: id(2),
        changes: { campaignEndsAt: '2026-12-10T00:00:00Z' },
      },
    ]);
    expect(errors[0]).toContain(
      'campaign price (800) must be below the price (700)',
    );
    expect(errors[1]).toContain('the campaign must end after it starts');
  });

  it('passes custom field problems on as errors', async () => {
    const { errors } = await check(
      setup({ services: [service(1)] }),
      [
        {
          action: 'updateService',
          serviceId: id(1),
          changes: { customFields: { nope: 'x' } },
        },
      ],
      () => {
        throw new BadRequestException('Unknown custom field: nope');
      },
    );
    expect(errors).toEqual([
      'draft 1 (updateService): Unknown custom field: nope',
    ]);
  });

  it('warns about large price changes, a removed price, switching off and long SEO texts', async () => {
    const { errors, checked } = await check(
      setup({ services: [service(1), service(2), service(3), service(4)] }),
      [
        priceDraft(1, 1500),
        priceDraft(2, 1290),
        priceDraft(3, null),
        {
          action: 'updateService',
          serviceId: id(4),
          changes: { isActive: false, seoTitle: 'x'.repeat(80) },
        },
      ],
    );
    expect(errors).toEqual([]);
    expect(checked.map((draft) => draft.warnings)).toEqual([
      ['Price 1000 → 1500 (+50 %)'],
      [],
      ['Removes the price (now 1000)'],
      [
        'Switches the service off: it leaves the store',
        'SEO title is 80 characters (guideline: 70)',
      ],
    ]);
  });

  it('accepts a SKU; warns only when it replaces or removes one', async () => {
    const sku = (n: number, value: string | null): DraftRequest => ({
      action: 'updateService',
      serviceId: id(n),
      changes: { sku: value },
    });
    const { errors, checked } = await check(
      setup({
        services: [
          service(1),
          service(2, { sku: 'old' }),
          service(3, { sku: 'old' }),
        ],
      }),
      [sku(1, 'repplahdm'), sku(2, 'new'), sku(3, null)],
    );
    expect(errors).toEqual([]);
    expect(checked.map((draft) => draft.warnings)).toEqual([
      [],
      ['Changes the SKU (now old)'],
      ['Removes the SKU (now old)'],
    ]);
  });
});
