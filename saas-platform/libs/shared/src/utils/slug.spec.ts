import { toSlug } from './slug';

describe('toSlug', () => {
  it('makes URL-safe slugs with Swedish transliteration', () => {
    expect(toSlug('iPhone 15 Pro')).toBe('iphone-15-pro');
    expect(toSlug('Skärmbyte Åtgärd')).toBe('skarmbyte-atgard');
    expect(toSlug('Ö & Ä / test')).toBe('o-a-test');
  });
});
