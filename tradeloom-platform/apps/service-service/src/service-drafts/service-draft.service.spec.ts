import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ServiceDraftInputSchema, serviceDraftTargetId } from '@app/shared';
import type { ApiTokenScope, PrismaService } from '@app/shared';
import type { z } from 'zod';
import type { CustomFieldService } from '../custom-field.service';
import type { ServiceService } from '../service.service';
import type { ServiceTemplateService } from '../service-template.service';
import { ServiceDraftService } from './service-draft.service';

const T = 't1';
const SET = 'set1';
/** The set's updatedAt as the approver saw it */
const SEEN = '2026-12-09T10:00:00.000Z';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const drafted = new Date('2026-12-08T10:00:00Z');
const later = new Date('2026-12-08T11:00:00Z');

function draftRow(
  position: number,
  request: z.input<typeof ServiceDraftInputSchema>,
) {
  const payload = ServiceDraftInputSchema.parse(request);
  return {
    id: `d${position}`,
    position,
    action: payload.action,
    targetId: serviceDraftTargetId(payload),
    payload,
    baseUpdatedAt: payload.action === 'createService' ? null : drafted,
    status: 'pending',
  };
}

interface Rows {
  services?: { id: string; updatedAt: Date; name?: string }[];
  templates?: {
    id: string;
    updatedAt: Date;
    name?: string;
    namePattern?: string | null;
    options?: { id: string; label: string | null }[];
  }[];
  entities?: {
    id: string;
    name: string;
    entityVariants: { entityVariant: { id: string; name: string } }[];
  }[];
  options?: {
    id: string;
    updatedAt: Date;
    key: string | null;
    label: string | null;
    serviceTemplateId: string;
  }[];
}

function setup(drafts: ReturnType<typeof draftRow>[], rows: Rows) {
  const byIds =
    <R extends { id: string }>(found: R[]) =>
    ({
      where,
    }: {
      where: { id?: { in: string[] }; serviceTemplateId?: string };
    }) =>
      Promise.resolve(
        found.filter(
          (row) =>
            (!where.id || where.id.in.includes(row.id)) &&
            (!where.serviceTemplateId ||
              ('serviceTemplateId' in row &&
                row.serviceTemplateId === where.serviceTemplateId)),
        ),
      );
  const prisma = {
    serviceChangeSet: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({ id: SET, drafts: [] }),
    },
    serviceDraft: {
      updateMany: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue(drafts),
    },
    service: { findMany: jest.fn(byIds(rows.services ?? [])) },
    entity: { findMany: jest.fn(byIds(rows.entities ?? [])) },
    serviceTemplate: { findMany: jest.fn(byIds(rows.templates ?? [])) },
    serviceOption: {
      findMany: jest.fn(byIds(rows.options ?? [])),
      findFirst: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(
          (rows.options ?? []).find((option) => option.id === where.id) ?? null,
        ),
      ),
    },
  };
  const services = {
    update: jest.fn().mockResolvedValue({}),
    create: jest.fn().mockResolvedValue({}),
  };
  const templates = { update: jest.fn().mockResolvedValue({}) };
  const service = new ServiceDraftService(
    prisma as unknown as PrismaService,
    services as unknown as ServiceService,
    templates as unknown as ServiceTemplateService,
    {} as CustomFieldService,
  );
  const statusOf = (draftId: string) =>
    (
      prisma.serviceDraft.update.mock.calls as [
        { where: { id: string }; data: { status: string; error?: string } },
      ][]
    ).find(([args]) => args.where.id === draftId)?.[0].data;
  return { prisma, services, templates, service, statusOf };
}

const approve = (
  service: ServiceDraftService,
  excludeDraftIds: string[] = [],
) => service.approve(T, SET, 'admin', { excludeDraftIds, seenUpdatedAt: SEEN });

describe('ServiceDraftService.approve', () => {
  it('applies a service update through the screens’ update, in its full shape', async () => {
    const drafts = [
      draftRow(0, {
        action: 'updateService',
        serviceId: id(1),
        changes: { price: 1290 },
      }),
    ];
    const { services, service, statusOf, prisma } = setup(drafts, {
      services: [{ id: id(1), updatedAt: drafted }],
    });
    await approve(service);
    expect(services.update).toHaveBeenCalledWith(
      T,
      id(1),
      expect.objectContaining({ price: 1290 }),
    );
    // Fields not drafted stay absent: the update keeps their stored values
    const dto = (services.update.mock.calls[0] as [string, string, object])[2];
    expect(Object.entries(dto).filter(([, v]) => v !== undefined)).toEqual([
      ['price', 1290],
    ]);
    expect(statusOf('d0')).toMatchObject({ status: 'applied' });
    expect(prisma.serviceChangeSet.update).toHaveBeenCalledWith({
      where: { id: SET },
      data: { status: 'applied' },
    });
  });

  it('creates a new service through the screens’ create, named from its type’s pattern', async () => {
    const newService = {
      action: 'createService' as const,
      entityId: id(1),
      serviceTemplateId: id(10),
      serviceOptionId: id(11),
      fields: { price: 2499, sku: 'rep17skaori' },
    };
    const { services, service, statusOf } = setup([draftRow(0, newService)], {
      entities: [{ id: id(1), name: 'iPhone 17', entityVariants: [] }],
      templates: [
        {
          id: id(10),
          updatedAt: drafted,
          name: 'Skärmbyte',
          namePattern: '{entity_name} {template_name} ({variant_name})',
          options: [{ id: id(11), label: 'Original' }],
        },
      ],
    });
    await approve(service);
    const dto = (services.create.mock.calls[0] as [string, object])[1];
    expect(
      Object.fromEntries(
        Object.entries(dto).filter(([, value]) => value !== undefined),
      ),
    ).toEqual({
      name: 'iPhone 17 Skärmbyte (Original)',
      entityId: id(1),
      serviceTemplateId: id(10),
      serviceOptionId: id(11),
      entityVariantId: null,
      price: 2499,
      sku: 'rep17skaori',
    });
    expect(statusOf('d0')).toMatchObject({ status: 'applied' });
  });

  it('skips a new service whose combination someone created since drafting', async () => {
    const { services, service, statusOf } = setup(
      [
        draftRow(0, {
          action: 'createService',
          entityId: id(1),
          serviceTemplateId: id(10),
          serviceOptionId: id(11),
        }),
      ],
      {
        // The combination lookup answers the service holding it
        services: [
          { id: id(5), updatedAt: later, name: 'iPhone 17 Skärmbyte' },
        ],
      },
    );
    await approve(service);
    expect(services.create).not.toHaveBeenCalled();
    expect(statusOf('d0')).toMatchObject({
      status: 'stale',
      error:
        '"iPhone 17 Skärmbyte" was created for this combination after this draft was made',
    });
  });

  it('skips a record edited since drafting as stale and goes on', async () => {
    const drafts = [
      draftRow(0, {
        action: 'updateService',
        serviceId: id(1),
        changes: { price: 1 },
      }),
      draftRow(1, {
        action: 'updateServiceType',
        serviceTemplateId: id(2),
        changes: { warrantyMonths: 12 },
      }),
    ];
    const { services, templates, service, statusOf } = setup(drafts, {
      services: [{ id: id(1), updatedAt: later }],
      templates: [{ id: id(2), updatedAt: drafted }],
    });
    await approve(service);
    expect(services.update).not.toHaveBeenCalled();
    expect(statusOf('d0')).toMatchObject({ status: 'stale' });
    expect(templates.update).toHaveBeenCalledWith(
      T,
      id(2),
      expect.objectContaining({ warrantyMonths: 12 }),
    );
    expect(statusOf('d1')).toMatchObject({ status: 'applied' });
  });

  it('changes an option through its type’s whole list, the others as they are', async () => {
    const options = [
      {
        id: id(11),
        key: 'original',
        label: 'Original',
        serviceTemplateId: id(2),
        updatedAt: drafted,
      },
      {
        id: id(12),
        key: 'standard',
        label: 'Standard',
        serviceTemplateId: id(2),
        updatedAt: drafted,
      },
    ];
    const drafts = [
      draftRow(0, {
        action: 'updateServiceOption',
        serviceOptionId: id(12),
        changes: { description: 'Kompatibel skärm', warrantyMonths: 6 },
      }),
    ];
    const { templates, service } = setup(drafts, { options });
    await approve(service);
    const dto = (
      templates.update.mock.calls[0] as [
        string,
        string,
        { options: Record<string, unknown>[] },
      ]
    )[2];
    expect(dto.options).toEqual([
      expect.objectContaining({
        id: id(11),
        key: 'original',
        label: 'Original',
      }),
      expect.objectContaining({
        id: id(12),
        key: 'standard',
        label: 'Standard',
        description: 'Kompatibel skärm',
        warrantyMonths: 6,
      }),
    ]);
    expect(dto.options[0].description).toBeUndefined();
  });

  it('stops at a failure; drafts before it stay applied', async () => {
    const drafts = [0, 1, 2].map((n) =>
      draftRow(n, {
        action: 'updateService',
        serviceId: id(n + 1),
        changes: { price: 100 },
      }),
    );
    const { services, service, statusOf, prisma } = setup(drafts, {
      services: [1, 2, 3].map((n) => ({ id: id(n), updatedAt: drafted })),
    });
    services.update
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new ConflictException('Taken'));
    await approve(service);
    expect(services.update).toHaveBeenCalledTimes(2);
    expect(statusOf('d0')).toMatchObject({ status: 'applied' });
    expect(statusOf('d1')).toEqual({ status: 'failed', error: 'Taken' });
    expect(statusOf('d2')).toBeUndefined();
    expect(prisma.serviceChangeSet.update).toHaveBeenCalledWith({
      where: { id: SET },
      data: { status: 'failed', error: 'Stopped at draft 2: Taken' },
    });
  });

  it('is claimed once: a second approval is a 409', async () => {
    const { service, prisma } = setup([], {});
    prisma.serviceChangeSet.updateMany.mockResolvedValue({ count: 0 });
    prisma.serviceChangeSet.findFirst.mockResolvedValue({ status: 'applied' });
    await expect(approve(service)).rejects.toBeInstanceOf(ConflictException);
  });

  it('scopes the claim and the left-out drafts by tenant', async () => {
    const { service, prisma } = setup([], {});
    await approve(service, ['d9']);
    expect(prisma.serviceChangeSet.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: SET,
          tenantId: T,
          status: 'pending',
          updatedAt: new Date(SEEN),
        },
      }),
    );
    expect(prisma.serviceDraft.updateMany).toHaveBeenCalledWith({
      where: { changeSetId: SET, tenantId: T, id: { in: ['d9'] } },
      data: { status: 'excluded' },
    });
  });

  it('refuses a set changed after the approver opened it', async () => {
    const { service, prisma, services } = setup([], {});
    prisma.serviceChangeSet.updateMany.mockResolvedValue({ count: 0 });
    prisma.serviceChangeSet.findFirst.mockResolvedValue({ status: 'pending' });
    await expect(approve(service)).rejects.toThrow('after you opened it');
    expect(services.update).not.toHaveBeenCalled();
  });
});

describe('ServiceDraftService.create: the prices permission', () => {
  const request = (changes: Record<string, unknown>) => ({
    title: 't',
    summary: 's',
    drafts: [
      ServiceDraftInputSchema.parse({
        action: 'updateService',
        serviceId: id(1),
        changes: { seoTitle: 'x' },
      }),
      ServiceDraftInputSchema.parse({
        action: 'updateService',
        serviceId: id(2),
        changes,
      }),
    ],
  });
  const drafter = (apiTokenScopes: ApiTokenScope[] | null) => ({
    userId: 'u1',
    apiTokenId: apiTokenScopes ? 'k1' : null,
    apiTokenScopes,
  });

  it('refuses price fields from a token without prices:draft, naming them, before reading anything', async () => {
    const { service, prisma } = setup([], {});
    const create = service.create(
      T,
      drafter(['content:read', 'services:draft']),
      request({ campaignPrice: 900, campaignEndsAt: '2027-01-01T00:00:00Z' }),
    );
    await expect(create).rejects.toBeInstanceOf(ForbiddenException);
    await expect(create).rejects.toThrow(
      'draft 2 (campaignPrice, campaignEndsAt)',
    );
    expect(prisma.serviceChangeSet.findFirst).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a token with prices:draft',
      ['content:read', 'services:draft', 'prices:draft'],
    ],
    ['a signed-in person', null],
  ] as const)('lets %s draft prices', async (_label, scopes) => {
    const { service } = setup([], {});
    const create = service.create(
      T,
      drafter(scopes ? [...scopes] : null),
      request({ price: 1 }),
    );
    // Past the permission: it fails later, on the stub's missing tables
    await expect(create).rejects.not.toBeInstanceOf(ForbiddenException);
  });
});

describe('ServiceDraftService.create: adding to a set', () => {
  it('replaces the set’s draft for the same record in its place, adds the rest', async () => {
    const existing = [
      draftRow(0, {
        action: 'updateService',
        serviceId: id(1),
        changes: { seoTitle: 'Old title' },
      }),
      draftRow(1, {
        action: 'updateServiceType',
        serviceTemplateId: id(5),
        changes: { warrantyMonths: 12 },
      }),
    ];
    const { prisma } = setup(existing, {
      services: [
        { id: id(1), updatedAt: drafted },
        { id: id(3), updatedAt: drafted },
      ],
    });
    const createMany = jest.fn();
    const withTx = Object.assign(prisma, {
      contentGuidelines: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: (run: (tx: unknown) => Promise<unknown>) => run(withTx),
    });
    withTx.serviceDraft = Object.assign(withTx.serviceDraft, { createMany });
    withTx.serviceChangeSet.update.mockResolvedValue({ id: SET });
    withTx.serviceChangeSet.findFirst.mockResolvedValue({
      id: SET,
      status: 'pending',
      drafts: [],
    });
    const service = new ServiceDraftService(
      withTx as unknown as PrismaService,
      {} as ServiceService,
      {} as ServiceTemplateService,
      {
        changeChecker: () => Promise.resolve(() => undefined),
      } as unknown as CustomFieldService,
    );

    await service.create(
      T,
      { userId: 'u1', apiTokenId: 'k1', apiTokenScopes: ['services:draft'] },
      {
        changeSetId: SET,
        drafts: [
          ServiceDraftInputSchema.parse({
            action: 'updateService',
            serviceId: id(1),
            changes: { seoTitle: 'New title' },
          }),
          ServiceDraftInputSchema.parse({
            action: 'updateService',
            serviceId: id(3),
            changes: { seoTitle: 'Another' },
          }),
        ],
      },
    );

    // The draft for service 1 is replaced in place: same row, the new changes
    expect(prisma.serviceDraft.update).toHaveBeenCalledWith({
      where: { id: 'd0' },
      data: expect.objectContaining({
        payload: expect.objectContaining({
          changes: { seoTitle: 'New title' },
        }) as unknown,
        baseUpdatedAt: drafted,
      }) as unknown,
    });
    // Service 3 is new to the set: added after the set's drafts
    expect(createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ targetId: id(3), position: 2 }) as unknown,
      ],
    });
    // The set is marked changed, so an approval of the old version is refused
    expect(prisma.serviceChangeSet.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          updatedAt: expect.any(Date) as unknown,
        }) as unknown,
      }),
    );
  });
});

describe('ServiceDraftService.editDraft', () => {
  const stored = draftRow(0, {
    action: 'updateService',
    serviceId: id(1),
    changes: { seoTitle: 'Claude’s title', seoDescription: 'Claude’s text' },
  });

  function editSetup(claimed = 1) {
    const { prisma } = setup([stored], {
      services: [{ id: id(1), updatedAt: later }],
    });
    const withTx = Object.assign(prisma, {
      contentGuidelines: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: (run: (tx: unknown) => Promise<unknown>) => run(withTx),
    });
    const findFirst = jest.fn().mockResolvedValue(stored);
    Object.assign(withTx.serviceDraft, { findFirst });
    withTx.serviceChangeSet.updateMany.mockResolvedValue({ count: claimed });
    withTx.serviceChangeSet.findFirst.mockResolvedValue({
      id: SET,
      status: 'pending',
      drafts: [],
    });
    const service = new ServiceDraftService(
      withTx as unknown as PrismaService,
      {} as ServiceService,
      {} as ServiceTemplateService,
      {
        changeChecker: () => Promise.resolve(() => undefined),
      } as unknown as CustomFieldService,
    );
    return { prisma: withTx, service, findFirst };
  }

  const edit = (
    service: ServiceDraftService,
    draft: z.input<typeof ServiceDraftInputSchema>,
  ) =>
    service.editDraft(T, SET, 'd0', 'admin', {
      draft: ServiceDraftInputSchema.parse(draft),
      seenUpdatedAt: SEEN,
    });

  it('replaces the draft whole, at the version the admin saw', async () => {
    const { prisma, service, findFirst } = editSetup();

    await edit(service, {
      action: 'updateService',
      serviceId: id(1),
      changes: { seoTitle: 'The admin’s title' },
    });

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'd0', changeSetId: SET, tenantId: T },
    });
    expect(prisma.serviceChangeSet.updateMany).toHaveBeenCalledWith({
      where: {
        id: SET,
        tenantId: T,
        status: 'pending',
        updatedAt: new Date(SEEN),
      },
      data: { updatedAt: expect.any(Date) as unknown },
    });
    // The description Claude drafted is gone; the record's updatedAt is read again
    expect(prisma.serviceDraft.update).toHaveBeenCalledWith({
      where: { id: 'd0' },
      data: expect.objectContaining({
        payload: expect.objectContaining({
          changes: { seoTitle: 'The admin’s title' },
        }) as unknown,
        baseUpdatedAt: later,
      }) as unknown,
    });
  });

  it('refuses a draft of another record', async () => {
    const { prisma, service } = editSetup();

    await expect(
      edit(service, {
        action: 'updateService',
        serviceId: id(2),
        changes: { seoTitle: 'Moved' },
      }),
    ).rejects.toThrow('same record');
    expect(prisma.serviceDraft.update).not.toHaveBeenCalled();
  });

  it('refuses a set changed after the admin opened it', async () => {
    const { prisma, service } = editSetup(0);

    await expect(
      edit(service, {
        action: 'updateService',
        serviceId: id(1),
        changes: { seoTitle: 'Late' },
      }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.serviceDraft.update).not.toHaveBeenCalled();
  });
});
