import { ConflictException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import { ServiceImportService } from './service-import.service';
import type { ServiceEvents } from './service-events';
import type { CustomFieldService } from './custom-field.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('ServiceImportService.generate', () => {
  const setup = () => {
    const prisma = {
      entity: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'e1',
            name: 'iPhone 15',
            entityVariants: [{ entityVariant: { id: 'v1', name: 'Pro' } }],
          },
        ]),
      },
      serviceTemplate: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'tpl1',
            name: 'Skärmbyte',
            hasVariants: true,
            variantSchema: {
              options: [
                { key: 'original', label: 'Original' },
                { key: 'premium', label: 'Premium' },
              ],
            },
          },
          { id: 'tpl2', name: 'Batteribyte', hasVariants: false },
        ]),
      },
    };
    const service = new ServiceImportService(
      prisma as unknown as PrismaService,
      {} as ServiceEvents,
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
    );
    const created: string[] = [];
    const internals = service as unknown as {
      createGeneratedService: (
        tenantId: string,
        entity: unknown,
        template: { name: string },
        option: { key: string } | null,
        entityVariantId?: string,
      ) => Promise<void>;
    };
    return { service, internals, created };
  };

  it('creates every other combination when one already exists', async () => {
    const { service, internals, created } = setup();
    internals.createGeneratedService = jest.fn(
      (
        _t: string,
        _e: unknown,
        template: { name: string },
        option: { key: string } | null,
        entityVariantId?: string,
      ) => {
        const key = `${template.name}/${option?.key ?? '-'}/${entityVariantId ?? '-'}`;
        if (key === 'Skärmbyte/original/v1') {
          return Promise.reject(
            new ConflictException(
              'Service with slug "iphone-15-pro-skarmbyte-original" already exists',
            ),
          );
        }
        created.push(key);
        return Promise.resolve();
      },
    );

    const result = await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      variantSelections: { tpl1: ['original', 'premium'] },
      entityVariantSelections: { e1: ['v1'] },
      price: 799,
      currency: 'SEK',
    });

    expect(created).toEqual(['Skärmbyte/premium/v1', 'Batteribyte/-/v1']);
    expect(result).toEqual({
      created: 2,
      errors: [
        'Entity "iPhone 15" + Template "Skärmbyte": Service with slug "iphone-15-pro-skarmbyte-original" already exists',
      ],
    });
  });

  it('only links entity variants of the entity itself, reporting the others', async () => {
    const { service, internals, created } = setup();
    const record = jest.fn(
      (
        _t: string,
        _e: unknown,
        template: { name: string },
        _option: unknown,
        entityVariantId?: string,
      ) => {
        created.push(`${template.name}/${entityVariantId ?? '-'}`);
        return Promise.resolve();
      },
    );
    internals.createGeneratedService = record;

    // 'other-tenant' is not linked to e1 (it could belong to another tenant)
    const mixed = await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      variantSelections: { tpl1: ['original'] },
      entityVariantSelections: { e1: ['v1', 'other-tenant'] },
      currency: 'SEK',
    });
    expect(created).toEqual(['Skärmbyte/v1', 'Batteribyte/v1']);
    expect(mixed.errors).toEqual([
      'Entity "iPhone 15": 1 selected entity variant(s) not linked to it',
    ]);

    // None of the chosen variants is linked: nothing, not a service without one
    created.length = 0;
    const foreign = await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      variantSelections: { tpl1: ['original'] },
      entityVariantSelections: { e1: ['other-tenant'] },
      currency: 'SEK',
    });
    expect(created).toEqual([]);
    expect(foreign.created).toBe(0);
  });

  it('reads the entity variant links of the tenant only', async () => {
    const { service, internals } = setup();
    internals.createGeneratedService = jest.fn(() => Promise.resolve());
    await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      variantSelections: { tpl1: ['original'] },
      currency: 'SEK',
    });
    const prisma = (
      service as unknown as { prisma: { entity: { findMany: jest.Mock } } }
    ).prisma;
    expect(prisma.entity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['e1'] }, tenantId: TENANT },
        include: {
          entityVariants: {
            where: { tenantId: TENANT },
            include: { entityVariant: true },
          },
        },
      }),
    );
  });

  it('reports a template with variants but none selected, and skips it', async () => {
    const { service, internals, created } = setup();
    internals.createGeneratedService = jest.fn(
      (
        _t: string,
        _e: unknown,
        template: { name: string },
        option: { key: string } | null,
      ) => {
        created.push(`${template.name}/${option?.key ?? '-'}`);
        return Promise.resolve();
      },
    );

    const result = await service.generate(TENANT, {
      entityIds: ['e1'],
      templateIds: ['tpl1', 'tpl2'],
      currency: 'SEK',
    });

    expect(created).toEqual(['Batteribyte/-']);
    expect(result.errors).toEqual([
      'Template "Skärmbyte" has variants but no variant options selected',
    ]);
  });
});
