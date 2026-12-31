import { describe, expect, it } from 'vitest';
import { monthLabel, usageLevel, usageShare } from './chat-usage';

describe('monthLabel', () => {
  it('names the month in English', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(monthLabel('2027-01')).toBe('January 2027');
    expect(monthLabel('2026-12', 'sv-SE')).toBe('december 2026');
  });
});

describe('usageShare', () => {
  it('rounds down, warns from 80 % and stops the bar at 100 %', () => {
    expect(usageShare(799, 1000)).toEqual({ percent: 79, color: 'bg-indigo-500' });
    expect(usageShare(800, 1000)).toEqual({ percent: 80, color: 'bg-amber-500' });
    expect(usageShare(1200, 1000)).toEqual({ percent: 100, color: 'bg-red-500' });
  });
});

describe('usageLevel', () => {
  it('warns from 80 % and is full at 100 %', () => {
    expect([79, 80, 99, 100].map(usageLevel)).toEqual(['normal', 'warning', 'warning', 'full']);
  });
});
