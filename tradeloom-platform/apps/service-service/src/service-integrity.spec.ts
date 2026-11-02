import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import { ServiceIntegrity } from './service-integrity';

const TENANT = '11111111-1111-4111-8111-111111111111';

const setup = (options: { id: string; label: string | null }[]) => {
  const prisma = {
    serviceOption: { findMany: jest.fn().mockResolvedValue(options) },
    entityEntityVariant: { findFirst: jest.fn() },
    service: { findFirst: jest.fn() },
  };
  return {
    prisma,
    integrity: new ServiceIntegrity(prisma as unknown as PrismaService),
  };
};

describe('ServiceIntegrity.resolveOption', () => {
  const screen = [
    { id: 'o1', label: 'Original' },
    { id: 'o2', label: 'Premium' },
  ];

  it("takes the named option when it is the type's own", async () => {
    const { integrity, prisma } = setup(screen);
    await expect(
      integrity.resolveOption(TENANT, 'tpl1', 'o2'),
    ).resolves.toMatchObject({ id: 'o2' });
    expect(prisma.serviceOption.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, serviceTemplateId: 'tpl1' },
      }),
    );
  });

  it("refuses another type's option", async () => {
    const { integrity } = setup(screen);
    await expect(
      integrity.resolveOption(TENANT, 'tpl1', 'o-battery'),
    ).rejects.toThrow(BadRequestException);
  });

  it('gives the only option without a choice, and asks for one among several', async () => {
    await expect(
      setup([{ id: 'o-battery', label: null }]).integrity.resolveOption(
        TENANT,
        'tpl2',
      ),
    ).resolves.toMatchObject({ id: 'o-battery' });
    await expect(
      setup(screen).integrity.resolveOption(TENANT, 'tpl1'),
    ).rejects.toThrow('Choose an option: Original, Premium');
  });
});

describe('ServiceIntegrity.assertVariantOfEntity', () => {
  it('accepts no variant, or one linked to the entity in the tenant', async () => {
    const { integrity, prisma } = setup([]);
    await integrity.assertVariantOfEntity(TENANT, 'e1', null);
    expect(prisma.entityEntityVariant.findFirst).not.toHaveBeenCalled();

    prisma.entityEntityVariant.findFirst.mockResolvedValue({ id: 'link' });
    await integrity.assertVariantOfEntity(TENANT, 'e1', 'v1');
    expect(prisma.entityEntityVariant.findFirst).toHaveBeenCalledWith({
      where: { tenantId: TENANT, entityId: 'e1', entityVariantId: 'v1' },
      select: { id: true },
    });
  });

  it('refuses a variant the entity does not have', async () => {
    const { integrity, prisma } = setup([]);
    prisma.entityEntityVariant.findFirst.mockResolvedValue(null);
    await expect(
      integrity.assertVariantOfEntity(TENANT, 'e1', 'v-other'),
    ).rejects.toThrow('The entity variant is not linked to the entity');
  });
});

describe('ServiceIntegrity.assertCombinationFree', () => {
  const combination = {
    entityId: 'e1',
    serviceTemplateId: 'tpl1',
    serviceOptionId: 'o1',
    entityVariantId: null,
  };

  it('names the service that already has the combination (no variant = a value)', async () => {
    const { integrity, prisma } = setup([]);
    prisma.service.findFirst.mockResolvedValue({ name: 'iPhone 15 Skärmbyte' });
    await expect(
      integrity.assertCombinationFree(TENANT, combination),
    ).rejects.toThrow(ConflictException);
    expect(prisma.service.findFirst).toHaveBeenCalledWith({
      where: { tenantId: TENANT, ...combination },
      select: { name: true },
    });
  });

  it('leaves out the service being edited', async () => {
    const { integrity, prisma } = setup([]);
    prisma.service.findFirst.mockResolvedValue(null);
    await integrity.assertCombinationFree(TENANT, combination, 's1');
    expect(prisma.service.findFirst).toHaveBeenCalledWith({
      where: { tenantId: TENANT, ...combination, id: { not: 's1' } },
      select: { name: true },
    });
  });
});
