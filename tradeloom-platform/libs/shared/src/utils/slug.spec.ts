import { firstFreeSlug, toSlug } from './slug';

describe('toSlug', () => {
  it('makes URL-safe slugs with Swedish transliteration', () => {
    expect(toSlug('iPhone 15 Pro')).toBe('iphone-15-pro');
    expect(toSlug('Skärmbyte Åtgärd')).toBe('skarmbyte-atgard');
    expect(toSlug('Ö & Ä / test')).toBe('o-a-test');
  });
});

describe('firstFreeSlug', () => {
  it('keeps a free slug and numbers a taken one from 2', () => {
    expect(firstFreeSlug('mobilfix', [])).toBe('mobilfix');
    expect(firstFreeSlug('mobilfix', ['mobilfix'])).toBe('mobilfix-2');
    expect(
      firstFreeSlug('mobilfix', ['mobilfix', 'mobilfix-2', 'mobilfix-pro']),
    ).toBe('mobilfix-3');
  });
});
