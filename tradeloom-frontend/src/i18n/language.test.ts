import { describe, expect, it } from 'vitest';
import { browserLanguage, pickUiLanguage } from './language';

describe('browserLanguage', () => {
  it('takes the first language we have, by preference', () => {
    expect(browserLanguage('sv-SE,sv;q=0.9,en;q=0.8')).toBe('sv');
    expect(browserLanguage('de-DE,en-GB;q=0.8,sv;q=0.5')).toBe('en');
    expect(browserLanguage('en;q=0.5,sv;q=0.9')).toBe('sv');
  });

  it('has none for a browser in another language only, or none at all', () => {
    expect(browserLanguage('de-DE,fr;q=0.8')).toBeNull();
    expect(browserLanguage('')).toBeNull();
    expect(browserLanguage(null)).toBeNull();
    expect(browserLanguage('sv;q=0')).toBeNull();
  });
});

describe('pickUiLanguage', () => {
  it('prefers the chosen language, then the browser’s, then Swedish', () => {
    expect(pickUiLanguage('en', 'sv-SE')).toBe('en');
    expect(pickUiLanguage(undefined, 'en-US')).toBe('en');
    expect(pickUiLanguage('xx', 'de')).toBe('sv');
    expect(pickUiLanguage(null, null)).toBe('sv');
  });
});
