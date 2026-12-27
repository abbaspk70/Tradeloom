import type { PrismaService } from '@app/shared';
import type { ChatSettingsService } from '../chat-settings.service';
import { DEFAULT_CHAT_SETTINGS } from '../chat-settings.service';
import { WidgetAccessService } from './widget-access.service';

describe('WidgetAccessService', () => {
  const prisma = { chatKey: { findFirst: jest.fn() } };
  const settings = { get: jest.fn() };
  const service = new WidgetAccessService(
    prisma as unknown as PrismaService,
    settings as unknown as ChatSettingsService,
  );
  const shopSettings = {
    ...DEFAULT_CHAT_SETTINGS,
    enabled: true,
    allowedOrigins: ['https://shop.example'],
  };
  const tenant = {
    isActive: true,
    approval: 'approved',
    features: ['chat'],
    chatContactOnly: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatKey.findFirst.mockResolvedValue({ tenantId: 't1', tenant });
    settings.get.mockResolvedValue(shopSettings);
  });

  it('names the key’s shop for one of its websites', async () => {
    await expect(
      service.resolve('tl_chat_key', 'https://SHOP.example'),
    ).resolves.toEqual({
      tenantId: 't1',
      settings: shopSettings,
      contactOnly: false,
    });
    expect(prisma.chatKey.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'tl_chat_key', revokedAt: null },
      }),
    );
    expect(settings.get).toHaveBeenCalledWith('t1');
  });

  it.each([
    ['an unknown or revoked key', null],
    [
      'an inactive shop',
      { tenantId: 't1', tenant: { ...tenant, isActive: false } },
    ],
    [
      'a shop waiting for approval',
      { tenantId: 't1', tenant: { ...tenant, approval: 'pending' } },
    ],
    [
      'a plan without chat',
      { tenantId: 't1', tenant: { ...tenant, features: ['catalog'] } },
    ],
  ])(
    'answers 404 for %s, as for any key that does not work',
    async (_, found) => {
      prisma.chatKey.findFirst.mockResolvedValue(found);
      await expect(
        service.resolve('tl_chat_key', 'https://shop.example'),
      ).rejects.toMatchObject({
        status: 404,
        message: 'This chat is not available',
      });
    },
  );

  it('keeps the contact form of a shop whose plan ended with the chat', async () => {
    prisma.chatKey.findFirst.mockResolvedValue({
      tenantId: 't1',
      tenant: { ...tenant, features: [], chatContactOnly: true },
    });
    await expect(
      service.resolve('tl_chat_key', 'https://shop.example'),
    ).resolves.toMatchObject({ tenantId: 't1', contactOnly: true });
  });

  it('answers 404 while the shop’s chat is switched off', async () => {
    settings.get.mockResolvedValue({ ...shopSettings, enabled: false });
    await expect(
      service.resolve('tl_chat_key', 'https://shop.example'),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('refuses (403) another website and a request without an Origin', async () => {
    await expect(
      service.resolve('tl_chat_key', 'https://other.example'),
    ).rejects.toMatchObject({ status: 403 });
    await expect(service.resolve('tl_chat_key', null)).rejects.toMatchObject({
      status: 403,
    });
  });
});
