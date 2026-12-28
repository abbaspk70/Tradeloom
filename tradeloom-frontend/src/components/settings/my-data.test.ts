import { describe, expect, it } from 'vitest';
import { myDataFileName } from './my-data';

describe('myDataFileName', () => {
  it("names the shop's day, also just after midnight there", () => {
    expect(myDataFileName('2026-12-28T10:00:00.000Z')).toBe('tradeloom-my-data-2026-12-28.json');
    expect(myDataFileName('2026-12-28T23:30:00.000Z')).toBe('tradeloom-my-data-2026-12-29.json');
  });
});
