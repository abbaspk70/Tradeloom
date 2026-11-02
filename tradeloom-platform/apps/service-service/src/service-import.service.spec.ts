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
