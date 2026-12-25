import type { PrismaService } from '@app/shared';
import {
  ChatSettingsService,
  DEFAULT_CHAT_SETTINGS,
} from './chat-settings.service';
import type { ChatIndexWorker } from './knowledge/chat-index.worker';

describe('ChatSettingsService', () => {
  const prisma = {
    chatSettings: { findUnique: jest.fn(), upsert: jest.fn() },
  };
  const indexWorker = { requestRebuild: jest.fn() };
  const service = new ChatSettingsService(
    prisma as unknown as PrismaService,
    indexWorker as unknown as ChatIndexWorker,
  );
  const dto = {
    ...DEFAULT_CHAT_SETTINGS,
    enabled: true,
    language: 'en' as const,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatSettings.upsert.mockImplementation(
      ({ create }: { create: object }) => Promise.resolve(create),
    );
  });

  it('rebuilds the knowledge copy when the chat is switched on', async () => {
    prisma.chatSettings.findUnique.mockResolvedValue(null);
    await service.save('t1', dto);
    expect(indexWorker.requestRebuild).toHaveBeenCalledWith('t1');
  });

  it('does not rebuild on a save while it stays on, or while off', async () => {
    prisma.chatSettings.findUnique.mockResolvedValue({ enabled: true });
    await service.save('t1', dto);
    prisma.chatSettings.findUnique.mockResolvedValue(null);
    await service.save('t1', { ...dto, enabled: false });
    expect(indexWorker.requestRebuild).not.toHaveBeenCalled();
  });

  it('rebuilds when the service page link changes, also while off: it is in every service fact', async () => {
    const link = 'https://shop.example/pages/repairs/{entity_slug}';
    prisma.chatSettings.findUnique.mockResolvedValue({
      enabled: true,
      serviceLink: link,
    });
    await service.save('t1', { ...dto, serviceLink: link });
    expect(indexWorker.requestRebuild).not.toHaveBeenCalled();
    await service.save('t1', { ...dto, enabled: false, serviceLink: null });
    expect(indexWorker.requestRebuild).toHaveBeenCalledWith('t1');
  });

  it('rebuilds when the trade-in page link changes; a save without it keeps it', async () => {
    const link = 'https://shop.example/pages/salj/{entity_slug}';
    prisma.chatSettings.findUnique.mockResolvedValue({
      enabled: true,
      serviceLink: null,
      tradeInLink: null,
    });
    await service.save('t1', { ...dto, tradeInLink: link });
    expect(indexWorker.requestRebuild).toHaveBeenCalledTimes(1);

    // As a client from before the setting sends it
    await service.save('t1', { ...dto, tradeInLink: undefined });
    const update = (
      prisma.chatSettings.upsert.mock.calls[1] as [{ update: object }]
    )[0].update;
    expect(update).toHaveProperty('tradeInLink', undefined);
    expect(indexWorker.requestRebuild).toHaveBeenCalledTimes(1);
  });
});
