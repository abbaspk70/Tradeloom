import { describe, expect, it } from 'vitest';
import { ChatLookSchema } from '@tradeloom/contracts';
import type { ChatSettings } from '@/types';
import { lookFormSchema, lookFromForm, lookPreviewConfig, type LookForm } from './chat-look';

const form: LookForm = {
  botName: 'Fixy',
  subtitle: 'Svarar direkt',
  logoUrl: '',
  color: '#0f766e',
  position: 'left',
  sideMargin: '24',
  bottomMargin: '90',
  launcherLabel: 'Chatta med oss',
  launcherIcon: 'bot_bubble',
  greeting: 'Hej!',
  suggestions: [' Öppettider ', '', 'Vad kostar skärmbyte?', ''],
  teaserDelay: '8',
  hiddenPaths: ' /checkout \n\n/cart*\r\n',
};

const saved = {
  botName: 'Saved bot',
  greeting: 'Saved greeting',
  color: '#2563eb',
  sideMargin: 20,
  bottomMargin: 20,
  language: 'sv',
  privacyUrl: 'https://shop.se/privacy',
} as ChatSettings;

describe('lookFromForm', () => {
  it('leaves empty question boxes out, clears an empty logo and reads the distances', () => {
    const look = lookFromForm(form);
    expect(look).toMatchObject({
      logoUrl: null,
      sideMargin: 24,
      bottomMargin: 90,
      suggestions: ['Öppettider', 'Vad kostar skärmbyte?'],
      teaserDelay: 8,
      hiddenPaths: ['/checkout', '/cart*'],
    });
    expect(ChatLookSchema.safeParse(look).success).toBe(true);
  });

  it('refuses a greeting bubble delay under 3 seconds (0 is off) and a path without its /', () => {
    expect(ChatLookSchema.safeParse(lookFromForm({ ...form, teaserDelay: '0' })).success).toBe(true);
    expect(ChatLookSchema.safeParse(lookFromForm({ ...form, teaserDelay: '2' })).success).toBe(false);
    expect(ChatLookSchema.safeParse(lookFromForm({ ...form, teaserDelay: '' })).success).toBe(false);
    expect(ChatLookSchema.safeParse(lookFromForm({ ...form, hiddenPaths: 'checkout' })).success).toBe(false);
  });

  it('turns an empty distance into an error, not 0', () => {
    expect(ChatLookSchema.safeParse(lookFromForm({ ...form, sideMargin: '' })).success).toBe(false);
  });
});

describe('lookPreviewConfig', () => {
  it('shows the form as the widget gets it, with the saved language and privacy page', () => {
    expect(lookPreviewConfig({ ...form, logoUrl: 'https://res.cloudinary.com/x/logo.png' }, saved)).toEqual({
      botName: 'Fixy',
      subtitle: 'Svarar direkt',
      logoUrl: 'https://res.cloudinary.com/x/logo.png',
      greeting: 'Hej!',
      color: '#0f766e',
      position: 'left',
      sideMargin: 24,
      bottomMargin: 90,
      launcherLabel: 'Chatta med oss',
      launcherIcon: 'bot_bubble',
      suggestions: ['Öppettider', 'Vad kostar skärmbyte?'],
      teaserDelay: 8,
      hiddenPaths: [],
      language: 'sv',
      privacyUrl: 'https://shop.se/privacy',
      locations: [],
    });
  });

  it('keeps the saved values while a field is half typed', () => {
    const config = lookPreviewConfig(
      { ...form, botName: ' ', greeting: '', color: '#0f7', sideMargin: '', bottomMargin: '900', logoUrl: 'http://x' },
      saved,
    );
    expect(config).toMatchObject({
      botName: 'Saved bot',
      greeting: 'Saved greeting',
      color: '#2563eb',
      sideMargin: 20,
      bottomMargin: 200,
      logoUrl: null,
    });
  });

  it('shows the greeting bubble while its delay is on, also half typed', () => {
    expect(lookPreviewConfig({ ...form, teaserDelay: '0' }, saved).teaserDelay).toBe(0);
    expect(lookPreviewConfig({ ...form, teaserDelay: '' }, saved).teaserDelay).toBe(0);
    expect(lookPreviewConfig({ ...form, teaserDelay: '1' }, saved).teaserDelay).toBe(3);
  });
});

describe('lookFormSchema', () => {
  it('accepts the form and puts the contract’s issues on their fields', () => {
    expect(lookFormSchema.safeParse(form).success).toBe(true);
    const result = lookFormSchema.safeParse({ ...form, botName: ' ', color: 'blue', sideMargin: '', suggestions: ['Öppet?', 'Öppet?', '', ''] });
    expect(new Set(result.error?.issues.map((issue) => issue.path[0]))).toEqual(new Set(['botName', 'color', 'sideMargin', 'suggestions']));
  });
});
