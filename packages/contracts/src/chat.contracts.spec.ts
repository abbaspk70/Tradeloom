import {
  ChatTryMessageSchema,
  SaveChatSettingsSchema,
  ChatLookSchema,
  ChatWidgetFeedbackSchema,
  ChatConversationQuerySchema,
} from './chat.contracts';

const valid = {
  enabled: true,
  tone: 'friendly and short',
  language: 'sv',
  allowedOrigins: ['https://phoneneed.se', 'https://www.phoneneed.se/'],
  handOffEmail: 'support@example.test',
  privacyUrl: 'https://phoneneed.se/policies/privacy-policy',
  conversationDays: 90,
};

const look = {
  botName: 'PhoneNeed',
  subtitle: 'Svarar direkt',
  logoUrl: 'https://res.cloudinary.com/x/logo.png',
  color: '#0f766e',
  position: 'left',
  sideMargin: 24,
  bottomMargin: 90,
  launcherLabel: 'Chatta med oss',
  greeting: 'Hej! Vad kan jag hjälpa dig med?',
  suggestions: ['Vad kostar skärmbyte?', 'Öppettider'],
  teaserDelay: 0,
  hiddenPaths: ['/checkout', '/cart*'],
};

describe('ChatLookSchema', () => {
  it('takes a valid look, trimmed; an empty line and button text mean none', () => {
    expect(ChatLookSchema.parse({ ...look, botName: ' Fixy ' }).botName).toBe(
      'Fixy',
    );
    expect(
      ChatLookSchema.safeParse({
        ...look,
        subtitle: '',
        launcherLabel: '',
        logoUrl: null,
        suggestions: [],
      }).success,
    ).toBe(true);
  });

  it('takes a known button icon; without one the saved icon is kept', () => {
    expect(
      ChatLookSchema.parse({ ...look, launcherIcon: 'bot_bubble' })
        .launcherIcon,
    ).toBe('bot_bubble');
    expect(ChatLookSchema.parse(look).launcherIcon).toBeUndefined();
    expect(
      ChatLookSchema.safeParse({ ...look, launcherIcon: 'unicorn' }).success,
    ).toBe(false);
  });

  it('refuses a bad colour, corner, distance, an http logo and the look fields of Settings', () => {
    for (const bad of [
      { color: 'blue' },
      { position: 'top' },
      { sideMargin: 201 },
      { bottomMargin: -1 },
      { sideMargin: 1.5 },
      { logoUrl: 'http://example.com/logo.png' },
      { tone: 'short' },
    ]) {
      expect(ChatLookSchema.safeParse({ ...look, ...bad }).success).toBe(false);
    }
  });

  it('takes at most four different suggested questions of up to 80 characters', () => {
    expect(
      ChatLookSchema.safeParse({
        ...look,
        suggestions: ['a', 'b', 'c', 'd', 'e'],
      }).success,
    ).toBe(false);
    expect(
      ChatLookSchema.safeParse({ ...look, suggestions: ['a', 'a'] }).success,
    ).toBe(false);
    expect(
      ChatLookSchema.safeParse({ ...look, suggestions: ['x'.repeat(81)] })
        .success,
    ).toBe(false);
    expect(
      ChatLookSchema.safeParse({ ...look, suggestions: [' '] }).success,
    ).toBe(false);
  });
});

describe('the greeting bubble and hidden pages', () => {
  it('shows the bubble after 3 to 60 seconds, or never (0)', () => {
    for (const teaserDelay of [0, 3, 60]) {
      expect(ChatLookSchema.safeParse({ ...look, teaserDelay }).success).toBe(
        true,
      );
    }
    for (const teaserDelay of [2, 61, -1, 4.5]) {
      expect(ChatLookSchema.safeParse({ ...look, teaserDelay }).success).toBe(
        false,
      );
    }
  });

  it('takes paths from the site root, a * only at the end, each once', () => {
    expect(
      ChatLookSchema.parse({ ...look, hiddenPaths: [' /checkout '] })
        .hiddenPaths,
    ).toEqual(['/checkout']);
    for (const bad of [
      ['checkout'],
      ['https://shop.se/checkout'],
      ['/a*b'],
      ['/a b'],
      ['/a?x=1'],
      ['/a', '/a'],
    ]) {
      expect(
        ChatLookSchema.safeParse({ ...look, hiddenPaths: bad }).success,
      ).toBe(false);
    }
    expect(
      ChatLookSchema.safeParse({
        ...look,
        hiddenPaths: Array.from({ length: 21 }, (_, i) => `/p${i}`),
      }).success,
    ).toBe(false);
  });
});

describe("the visitor's thumbs", () => {
  const feedback = {
    key: 'tl_chat_aaaaaaaaaaaaaaaaaaaaaaaa',
    conversationId: '22222222-2222-4222-8222-222222222222',
    messageId: '33333333-3333-4333-8333-333333333333',
    feedback: 'up',
  };
  it('takes up, down or null (taken back), nothing else', () => {
    for (const value of ['up', 'down', null]) {
      expect(
        ChatWidgetFeedbackSchema.safeParse({ ...feedback, feedback: value })
          .success,
      ).toBe(true);
    }
    expect(
      ChatWidgetFeedbackSchema.safeParse({ ...feedback, feedback: 'meh' })
        .success,
    ).toBe(false);
    expect(
      ChatWidgetFeedbackSchema.safeParse({ ...feedback, extra: 1 }).success,
    ).toBe(false);
  });

  it('lets the Conversations screen filter on thumbs down', () => {
    expect(
      ChatConversationQuerySchema.parse({ filter: 'disliked' }).filter,
    ).toBe('disliked');
  });
});

describe('SaveChatSettingsSchema', () => {
  it('takes product questions only with a store among the Allowed websites', () => {
    const withStore = (productStore: string | null) =>
      SaveChatSettingsSchema.safeParse({
        ...valid,
        allowedOrigins: ['https://phoneneed.se'],
        productPlatform: 'shopify',
        productStore,
      });
    expect(withStore('https://PhoneNeed.se/').success).toBe(true);
    expect(withStore('https://elsewhere.example').success).toBe(false);
    expect(withStore(null).success).toBe(false);
    expect(
      SaveChatSettingsSchema.safeParse({ ...valid, productPlatform: null })
        .success,
    ).toBe(true);
  });

  it('takes valid settings; origins without the trailing slash, lower case', () => {
    const parsed = SaveChatSettingsSchema.parse({
      ...valid,
      allowedOrigins: ['https://PhoneNeed.se/'],
    });
    expect(parsed.allowedOrigins).toEqual(['https://phoneneed.se']);
    expect(SaveChatSettingsSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ['a path', 'https://phoneneed.se/pages/contact'],
    ['plain http', 'http://phoneneed.se'],
    ['not an address', 'phoneneed.se'],
    ['a wildcard', 'https://*.phoneneed.se'],
  ])('refuses an origin with %s', (_name, origin) => {
    expect(
      SaveChatSettingsSchema.safeParse({ ...valid, allowedOrigins: [origin] })
        .success,
    ).toBe(false);
  });

  it('allows http on localhost for testing', () => {
    expect(
      SaveChatSettingsSchema.safeParse({
        ...valid,
        allowedOrigins: ['http://localhost:3000'],
      }).success,
    ).toBe(true);
  });

  it('refuses unknown keys (also the look, saved on its own), an unknown language and an http privacy page', () => {
    expect(SaveChatSettingsSchema.safeParse({ ...valid, x: 1 }).success).toBe(
      false,
    );
    expect(
      SaveChatSettingsSchema.safeParse({ ...valid, language: 'de' }).success,
    ).toBe(false);
    expect(
      SaveChatSettingsSchema.safeParse({ ...valid, color: '#0f766e' }).success,
    ).toBe(false);
    expect(
      SaveChatSettingsSchema.safeParse({
        ...valid,
        privacyUrl: 'http://phoneneed.se/privacy',
      }).success,
    ).toBe(false);
  });

  it('clears the hand-off address and privacy page with null', () => {
    const parsed = SaveChatSettingsSchema.parse({
      ...valid,
      handOffEmail: null,
      privacyUrl: null,
    });
    expect(parsed.handOffEmail).toBeNull();
  });
});

describe('the service page link', () => {
  const parse = (serviceLink: string | null) =>
    SaveChatSettingsSchema.safeParse({ ...valid, serviceLink });

  it('takes an https address with the known placeholders, or null', () => {
    expect(
      parse('https://phoneneed.se/pages/categories/laga-{entity_slug}').success,
    ).toBe(true);
    expect(
      parse('https://shop.example/r?d={entity_name}&s={service_slug}').success,
    ).toBe(true);
    expect(parse(null).success).toBe(true);
    expect(SaveChatSettingsSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ['plain http', 'http://phoneneed.se/{entity_slug}'],
    ['no address', 'phoneneed.se/{entity_slug}'],
    ['an unknown placeholder', 'https://phoneneed.se/{device}'],
    ['a space', 'https://phoneneed.se/a b'],
  ])('refuses %s', (_name, link) => {
    expect(parse(link).success).toBe(false);
  });
});

describe('the trade-in page link', () => {
  const parse = (tradeInLink: string | null) =>
    SaveChatSettingsSchema.safeParse({ ...valid, tradeInLink });

  it('takes the device placeholders, or null', () => {
    expect(parse('https://phoneneed.se/pages/salj/{entity_slug}').success).toBe(
      true,
    );
    expect(parse(null).success).toBe(true);
  });

  it('refuses a service placeholder: a trade-in is per device', () => {
    expect(parse('https://phoneneed.se/salj/{service_slug}').success).toBe(
      false,
    );
    expect(parse('http://phoneneed.se/salj/{entity_slug}').success).toBe(false);
  });
});

describe('conversation days and Try it', () => {
  it('keeps conversations 30, 90 or 180 days only', () => {
    expect(
      SaveChatSettingsSchema.safeParse({ ...valid, conversationDays: 180 })
        .success,
    ).toBe(true);
    expect(
      SaveChatSettingsSchema.safeParse({ ...valid, conversationDays: 365 })
        .success,
    ).toBe(false);
  });

  it('takes a message up to 1000 characters', () => {
    expect(ChatTryMessageSchema.safeParse({ message: ' Hej ' }).success).toBe(
      true,
    );
    expect(
      ChatTryMessageSchema.safeParse({ message: 'x'.repeat(1001) }).success,
    ).toBe(false);
    expect(ChatTryMessageSchema.safeParse({ message: '  ' }).success).toBe(
      false,
    );
  });
});
