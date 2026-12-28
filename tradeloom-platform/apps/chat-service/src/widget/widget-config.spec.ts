import { DEFAULT_CHAT_SETTINGS } from '../chat-settings.service';
import { widgetConfig } from './widget-config';

describe('widgetConfig', () => {
  it('gives the look and words, never the keys, websites, emails or links', () => {
    const config = widgetConfig(
      {
        ...DEFAULT_CHAT_SETTINGS,
        botName: 'Fixy',
        subtitle: 'Svarar direkt',
        logoUrl: 'https://res.cloudinary.com/x/logo.png',
        position: 'left',
        sideMargin: 32,
        launcherLabel: 'Chatta',
        launcherIcon: 'bot_bubble',
        suggestions: ['Öppettider?'],
        teaserDelay: 8,
        hiddenPaths: ['/checkout'],
        allowedOrigins: ['https://shop.se'],
        handOffEmail: 'shop@example.test',
        serviceLink: 'https://shop.se/{service_slug}',
        tone: 'kort',
      },
      false,
      [{ id: 'l1', name: 'Vasastan' }],
    );
    expect(config).toEqual({
      botName: 'Fixy',
      subtitle: 'Svarar direkt',
      logoUrl: 'https://res.cloudinary.com/x/logo.png',
      greeting: DEFAULT_CHAT_SETTINGS.greeting,
      color: DEFAULT_CHAT_SETTINGS.color,
      position: 'left',
      sideMargin: 32,
      bottomMargin: 20,
      launcherLabel: 'Chatta',
      launcherIcon: 'bot_bubble',
      suggestions: ['Öppettider?'],
      teaserDelay: 8,
      hiddenPaths: ['/checkout'],
      language: 'en',
      privacyUrl: null,
      locations: [{ id: 'l1', name: 'Vasastan' }],
    });
  });
});
