import { describe, expect, it } from 'vitest';
import { icuArguments } from './icu-arguments';

describe('icuArguments', () => {
  it('reads simple values and tags', () => {
    expect(icuArguments('Hi {name}, see <link>this</link> {name}')).toEqual(['<link>', 'name']);
  });

  it('reads a plural’s or select’s value, not the words of its options', () => {
    expect(icuArguments('{count, plural, one {# fråga} other {# frågor}}')).toEqual(['count']);
    expect(icuArguments('Inte {feature, select, chat {chatten} other {{feature}}}')).toEqual(['feature']);
  });

  it('reads values inside options', () => {
    expect(icuArguments('{count, plural, one {# of {total}} other {# of {total} in {month}}}')).toEqual([
      'count',
      'month',
      'total',
    ]);
  });
});
