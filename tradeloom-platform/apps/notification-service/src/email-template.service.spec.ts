import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { EMAIL_KINDS } from '@app/shared';
import type { PrismaService } from '@app/shared';
import { EmailTemplateService } from './email-template.service';
import type { Shop, ShopService } from './shop.service';
import { DEFAULT_TEXTS } from './templates/render-email';

describe('EmailTemplateService', () => {
  const prisma = {
    emailTemplate: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const shop: Shop = {
    name: 'PhoneNeed',
    email: 'support@example.com',
    website: null,
    phone: null,
    locale: 'sv-SE',
    currency: 'SEK',
    address: null,
  };
  const shops = { load: jest.fn() };
  const config = { getOrThrow: () => 'https://app.example/' };
  const service = new EmailTemplateService(
    prisma as unknown as PrismaService,
    shops as unknown as ShopService,
    config as unknown as ConfigService,
  );
  const updatedAt = new Date('2026-12-08T10:00:00Z');

  beforeEach(() => {
    jest.resetAllMocks();
    shops.load.mockResolvedValue(shop);
  });

  it('lists every kind: the tenant’s own text, else the default', async () => {
    prisma.emailTemplate.findMany.mockResolvedValue([
      {
        kind: 'trade_in_request_alert',
        subject: 'Ny #{number}',
        body: '{devices}',
        updatedAt,
      },
    ]);
    const list = await service.list('t1');
    expect(prisma.emailTemplate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' } }),
    );
    expect(list).toHaveLength(EMAIL_KINDS.length);
    expect(list.slice(0, 2)).toEqual([
      {
        kind: 'trade_in_request_received',
        ...DEFAULT_TEXTS.trade_in_request_received,
        isDefault: true,
        updatedAt: null,
      },
      {
        kind: 'trade_in_request_alert',
        subject: 'Ny #{number}',
        body: '{devices}',
        isDefault: false,
        updatedAt: updatedAt.toISOString(),
      },
    ]);
  });

  it('sends the default text when the tenant has none', async () => {
    prisma.emailTemplate.findUnique.mockResolvedValue(null);
    await expect(
      service.textFor('t1', 'trade_in_request_received'),
    ).resolves.toBe(DEFAULT_TEXTS.trade_in_request_received);
    expect(prisma.emailTemplate.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_kind: { tenantId: 't1', kind: 'trade_in_request_received' },
        },
      }),
    );
  });

  it('saves a text for the caller’s tenant only', async () => {
    const dto = { subject: 'Tack #{number}', body: 'Hej {first_name}!' };
    prisma.emailTemplate.upsert.mockResolvedValue({
      kind: 'trade_in_request_received',
      ...dto,
      updatedAt,
    });
    const saved = await service.save('t1', 'trade_in_request_received', dto);
    expect(prisma.emailTemplate.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_kind: { tenantId: 't1', kind: 'trade_in_request_received' },
        },
        create: { tenantId: 't1', kind: 'trade_in_request_received', ...dto },
      }),
    );
    expect(saved.isDefault).toBe(false);
  });

  it('refuses a placeholder its kind does not have, naming it', async () => {
    // request_link is the shop's alert only; the customer never gets it
    const dto = { subject: 'Hej {first_name}', body: '{request_link} {nmber}' };
    await expect(
      service.save('t1', 'trade_in_request_received', dto),
    ).rejects.toThrow(
      new BadRequestException('Unknown placeholders: {request_link}, {nmber}'),
    );
    await expect(
      service.preview('t1', 'trade_in_request_received', dto),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.emailTemplate.upsert).not.toHaveBeenCalled();
  });

  it('resets by deleting the tenant’s text, returning the default', async () => {
    const result = await service.reset('t1', 'trade_in_request_alert');
    expect(prisma.emailTemplate.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', kind: 'trade_in_request_alert' },
    });
    expect(result).toMatchObject({ isDefault: true, updatedAt: null });
  });

  it('previews an unsaved text with example data and the tenant’s shop', async () => {
    const preview = await service.preview('t1', 'trade_in_request_alert', {
      subject: '#{number}: {device_count}',
      body: 'Se {request_link}',
    });
    expect(shops.load).toHaveBeenCalledWith('t1');
    expect(preview.subject).toBe('#1001: 2 enheter');
    expect(preview.html).toContain(
      '<a href="https://app.example/trade-in">https://app.example/trade-in</a>',
    );
  });
});
