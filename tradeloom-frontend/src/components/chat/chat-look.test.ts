import { describe, expect, it } from 'vitest';
import { ChatLookSchema } from '@tradeloom/contracts';
import type { ChatSettings } from '@/types';
import { lookFromForm, lookPreviewConfig, type LookForm } from './chat-look';

const form: LookForm = {
  botName: 'Fixy',
  subtitle: 'Svarar direkt',
  logoUrl: '',
  color: '#0f766e',
  position: 'left',
  sideMargin: '24',
  bottomMargin: '90',
  launcherLabel: 'Chatta med oss',
  greeting: 'Hej!',
  suggestions: [' Öppettider ', '', 'Vad kostar skärmbyte?', ''],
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
    });
    expect(ChatLookSchema.safeParse(look).success).toBe(true);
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
      suggestions: ['Öppettider', 'Vad kostar skärmbyte?'],
      language: 'sv',
      privacyUrl: 'https://shop.se/privacy',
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
});
