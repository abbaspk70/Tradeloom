import { ChatSettingsResponseSchema } from '@tradeloom/contracts';
import { describe, expect, it } from 'vitest';
import { chatSettingsForm, chatSettingsSchema, storeFor, toChatSettingsRequest, type ChatSettingsForm } from './chat-settings-form';

const SAVED = ChatSettingsResponseSchema.parse({
  enabled: true,
  tone: 'vänlig',
  language: 'sv',
  allowedOrigins: ['https://www.example.se', 'https://example.se'],
  handOffEmail: null,
  visitorCopy: true,
  weeklySummary: false,
  privacyUrl: null,
  serviceLink: null,
  tradeInLink: null,
  conversationDays: 90,
  productPlatform: null,
  productStore: null,
  botName: 'Boten',
  greeting: 'Hej!',
  color: '#0f766e',
  subtitle: '',
  logoUrl: null,
  position: 'right',
  sideMargin: 20,
  bottomMargin: 20,
  launcherLabel: '',
  launcherIcon: 'robot',
  suggestions: [],
  teaserDelay: 0,
  hiddenPaths: [],
});

const form = (changes: Partial<ChatSettingsForm> = {}): ChatSettingsForm => ({ ...chatSettingsForm(SAVED), ...changes });

describe('chat settings form', () => {
  it('starts from the saved settings and sends them back unchanged', () => {
    expect(form().origins).toBe('https://www.example.se\nhttps://example.se');
    expect(form().conversationDays).toBe('90');
    expect(toChatSettingsRequest(form())).toMatchObject({
      allowedOrigins: ['https://www.example.se', 'https://example.se'],
      handOffEmail: null,
      conversationDays: 90,
      productPlatform: null,
      productStore: null,
    });
  });

  it('sends the store only with a platform', () => {
    expect(toChatSettingsRequest(form({ productStore: 'https://example.se' })).productStore).toBeNull();
    expect(toChatSettingsRequest(form({ productPlatform: 'shopify', productStore: 'https://example.se' }))).toMatchObject({ productPlatform: 'shopify', productStore: 'https://example.se' });
  });

  it('puts the contract’s issues on their fields', () => {
    const result = chatSettingsSchema.safeParse(form({ origins: 'example.se', handOffEmail: 'not an email', productPlatform: 'shopify', productStore: 'https://other.se' }));
    expect(result.success).toBe(false);
    const fields = new Set(result.error?.issues.map((issue) => issue.path[0]));
    expect(fields).toEqual(new Set(['origins', 'handOffEmail', 'productStore']));
  });

  it('accepts valid settings', () => {
    expect(chatSettingsSchema.safeParse(form({ productPlatform: 'shopify', productStore: 'https://example.se' })).success).toBe(true);
  });

  it('offers the first website as the store', () => {
    expect(storeFor({ origins: 'https://a.se\nhttps://b.se', productStore: '' })).toBe('https://a.se');
    expect(storeFor({ origins: 'https://a.se', productStore: 'https://b.se' })).toBe('https://b.se');
  });
});
