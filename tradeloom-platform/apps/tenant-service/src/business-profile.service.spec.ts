import type { PrismaService } from '@app/shared';
import { BusinessProfileService } from './business-profile.service';

describe('BusinessProfileService', () => {
  const prisma = {
    businessProfile: { findUnique: jest.fn(), upsert: jest.fn() },
  };
  const service = new BusinessProfileService(
    prisma as unknown as PrismaService,
  );
  beforeEach(() => jest.resetAllMocks());

  it('reads the caller’s own profile', async () => {
    prisma.businessProfile.findUnique.mockResolvedValue(null);
    await expect(service.find('t1')).resolves.toBeNull();
    expect(prisma.businessProfile.findUnique).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
    });
  });

  it('saves the whole profile for the tenant, clearing what was left out', async () => {
    await service.save('t1', {
      name: 'PhoneNeed',
      locale: 'sv-SE',
      phone: '08-1',
    });
    const data = {
      name: 'PhoneNeed',
      website: null,
      email: null,
      phone: '08-1',
      bookingUrl: null,
      locale: 'sv-SE',
    };
    expect(prisma.businessProfile.upsert).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      create: { tenantId: 't1', ...data },
      update: data,
    });
  });
});
