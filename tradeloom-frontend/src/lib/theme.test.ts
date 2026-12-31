import { describe, expect, it } from 'vitest';
import { followsThemeChoice } from './theme';

describe('followsThemeChoice', () => {
  it('a moved screen and the pages under it follow the choice', () => {
    expect(followsThemeChoice('/dev/ui')).toBe(true);
    expect(followsThemeChoice('/dev/ui/forms')).toBe(true);
  });

  it('every other screen stays light, also one whose address only starts the same', () => {
    expect(followsThemeChoice('/dashboard')).toBe(false);
    expect(followsThemeChoice('/dev/uix')).toBe(false);
    expect(followsThemeChoice(null)).toBe(false);
  });
});
