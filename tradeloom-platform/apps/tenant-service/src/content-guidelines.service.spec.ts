import type { PrismaService } from '@app/shared';
import { ContentGuidelinesService } from './content-guidelines.service';

describe('ContentGuidelinesService', () => {
  const prisma = {
    contentGuidelines: { findUnique: jest.fn(), upsert: jest.fn() },
  };
  const service = new ContentGuidelinesService(
    prisma as unknown as PrismaService,
  );
  const row = {
    text: 'Lists newest first.',
    seoTitleMax: 70,
    seoDescriptionMax: 160,
    updatedAt: new Date('2026-12-03T12:00:00Z'),
  };

  beforeEach(() => jest.resetAllMocks());

  it('answers the defaults until the shop saves its own', async () => {
    prisma.contentGuidelines.findUnique.mockResolvedValue(null);
    await expect(service.find('t1')).resolves.toEqual({
      text: '',
      seoTitleMax: 70,
      seoDescriptionMax: 160,
      updatedAt: null,
    });
    expect(prisma.contentGuidelines.findUnique).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
    });
  });

  it('saves the tenant’s own row', async () => {
    prisma.contentGuidelines.upsert.mockResolvedValue(row);
    const dto = { text: row.text, seoTitleMax: 70, seoDescriptionMax: 160 };
    await expect(service.save('t1', dto)).resolves.toEqual({
      ...dto,
      updatedAt: '2026-12-03T12:00:00.000Z',
    });
    expect(prisma.contentGuidelines.upsert).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      create: { tenantId: 't1', ...dto },
      update: dto,
    });
  });
});
