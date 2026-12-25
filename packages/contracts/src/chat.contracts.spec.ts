import {
  ChatTryMessageSchema,
  SaveChatSettingsSchema,
  chatAllowance,
} from './chat.contracts';

const valid = {
  enabled: true,
  botName: 'PhoneNeed',
  greeting: 'Hej! Vad kan jag hjälpa dig med?',
  tone: 'friendly and short',
  language: 'sv',
  allowedOrigins: ['https://phoneneed.se', 'https://www.phoneneed.se/'],
  handOffEmail: 'support@example.test',
  privacyUrl: 'https://phoneneed.se/policies/privacy-policy',
  color: '#0f766e',
  conversationDays: 90,
};

describe('SaveChatSettingsSchema', () => {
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

  it('refuses unknown keys, an unknown language, a bad colour and an http privacy page', () => {
    expect(SaveChatSettingsSchema.safeParse({ ...valid, x: 1 }).success).toBe(
      false,
    );
    expect(
      SaveChatSettingsSchema.safeParse({ ...valid, language: 'de' }).success,
    ).toBe(false);
    expect(
      SaveChatSettingsSchema.safeParse({ ...valid, color: 'blue' }).success,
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

describe('conversation days, allowance and Try it', () => {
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

  it('gives each plan its allowance, a custom set the largest it includes', () => {
    expect(chatAllowance(['chat'])).toBe(1000);
    expect(chatAllowance(['chat', 'catalog'])).toBe(3000);
    expect(chatAllowance(['chat', 'catalog', 'store_sync', 'trade_in'])).toBe(
      5000,
    );
    expect(chatAllowance(['chat', 'trade_in'])).toBe(5000);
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
