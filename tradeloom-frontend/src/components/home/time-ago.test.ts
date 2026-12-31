import { describe, expect, it } from 'vitest';
import { timeAgo } from './time-ago';

const NOW = new Date('2026-12-31T12:00:00Z');
const before = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe('timeAgo', () => {
  it('words the time since in the reader’s language', () => {
    expect(timeAgo(before(20_000), NOW, 'sv-SE')).toBe('nu');
    expect(timeAgo(before(5 * 60_000), NOW, 'sv-SE')).toBe('för 5 minuter sedan');
    expect(timeAgo(before(3 * 3_600_000), NOW, 'en-GB')).toBe('3 hours ago');
    expect(timeAgo(before(26 * 3_600_000), NOW, 'sv-SE')).toBe('i går');
    expect(timeAgo(before(4 * 86_400_000), NOW, 'en-GB')).toBe('4 days ago');
  });
});
