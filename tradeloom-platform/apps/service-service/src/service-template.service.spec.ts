import { PrismaService } from '@app/shared';
import { ServiceTemplateService } from './service-template.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('ServiceTemplateService.delete', () => {
  const setup = (services: number) => {
    const prisma = {
      serviceTemplate: {
        findFirst: jest.fn().mockResolvedValue({ id: 't1', tenantId: TENANT }),
        delete: jest.fn().mockResolvedValue({}),
      },
      service: { count: jest.fn().mockResolvedValue(services) },
    };
    return {
      prisma,
      service: new ServiceTemplateService(prisma as unknown as PrismaService),
    };
  };

  it('refuses to delete a template with services until confirmed', async () => {
    const { prisma, service } = setup(165);
    await expect(service.deleteImpact(TENANT, 't1')).resolves.toMatchObject({
      services: 165,
    });
    await expect(service.delete(TENANT, 't1', false)).rejects.toThrow(
      'Also deletes 165 services',
    );
    expect(prisma.serviceTemplate.delete).not.toHaveBeenCalled();
    await service.delete(TENANT, 't1', true);
    expect(prisma.serviceTemplate.delete).toHaveBeenCalled();
  });

  it('deletes an unused template at once', async () => {
    const { prisma, service } = setup(0);
    await service.delete(TENANT, 't1', false);
    expect(prisma.serviceTemplate.delete).toHaveBeenCalled();
  });
});
