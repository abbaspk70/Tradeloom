import type { EventBusService, PrismaService } from '@app/shared';
import { BusinessProfileService } from './business-profile.service';

describe('BusinessProfileService', () => {
  const prisma = {
    businessProfile: { findUnique: jest.fn(), upsert: jest.fn() },
  };
  const eventBus = { publishLookupChange: jest.fn() };
  const service = new BusinessProfileService(
    prisma as unknown as PrismaService,
    eventBus as unknown as EventBusService,
  );
  const data = {
    name: 'PhoneNeed',
    website: null,
    email: null,
    phone: '08-1',
    bookingUrl: null,
    locale: 'sv-SE',
    currency: 'EUR',
  };
  beforeEach(() => jest.resetAllMocks());

  it('reads the caller’s own profile', async () => {
    prisma.businessProfile.findUnique.mockResolvedValue(null);
    await expect(service.find('t1')).resolves.toBeNull();
    expect(prisma.businessProfile.findUnique).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
    });
  });

  it('saves the whole profile for the tenant, clearing what was left out', async () => {
    prisma.businessProfile.upsert.mockResolvedValue({ id: 'p1', ...data });
    await service.save('t1', {
      name: 'PhoneNeed',
      locale: 'sv-SE',
      currency: 'EUR',
      phone: '08-1',
    });
    expect(prisma.businessProfile.upsert).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      create: { tenantId: 't1', ...data },
      update: data,
    });
  });

  it('announces the change after saving, every column on the first save', async () => {
    const saved = { id: 'p1', ...data };
    prisma.businessProfile.findUnique.mockResolvedValueOnce(null);
    prisma.businessProfile.upsert.mockResolvedValue(saved);
    await service.save('t1', {
      name: 'PhoneNeed',
      locale: 'sv-SE',
      currency: 'EUR',
      phone: '08-1',
    });
    expect(eventBus.publishLookupChange).toHaveBeenCalledWith(
      't1',
      'businessProfile',
      { id: 'p1' },
      saved,
    );

    const before = { ...saved, locale: 'en-GB' };
    prisma.businessProfile.findUnique.mockResolvedValueOnce(before);
    await service.save('t1', {
      name: 'PhoneNeed',
      locale: 'sv-SE',
      currency: 'EUR',
      phone: '08-1',
    });
    expect(eventBus.publishLookupChange).toHaveBeenLastCalledWith(
      't1',
      'businessProfile',
      before,
      saved,
    );
  });
});
