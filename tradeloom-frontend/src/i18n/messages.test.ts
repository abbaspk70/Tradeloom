import { describe, expect, it } from 'vitest';
import { BRAND_NAME } from '@tradeloom/brand';
import { MESSAGE_FILES, MESSAGES, withBrand } from './messages';
import { icuArguments } from './icu-arguments';

type Tree = { [key: string]: string | Tree };

const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.fromEntries(
    Object.entries(tree).flatMap(([key, value]) =>
      typeof value === 'string' ? [[`${prefix}${key}`, value]] : Object.entries(flatten(value, `${prefix}${key}.`)),
    ),
  );

// The values a message takes ({name}, {count, plural, …}) and its tags (<link>…</link>)
const argumentsOf = icuArguments;

const english = flatten(MESSAGE_FILES.en);

describe('the message files', () => {
  it.each(Object.entries(MESSAGE_FILES).filter(([language]) => language !== 'en'))('%s has every English key and no other', (_, messages) => {
    expect(Object.keys(flatten(messages)).sort()).toEqual(Object.keys(english).sort());
  });

  it.each(Object.entries(MESSAGE_FILES).filter(([language]) => language !== 'en'))('%s takes the same values and tags in each message', (_, messages) => {
    const other = flatten(messages);
    const differing = Object.keys(english).filter((key) => argumentsOf(english[key]).join() !== argumentsOf(other[key] ?? '').join());
    expect(differing).toEqual([]);
  });

  it('has no empty message', () => {
    for (const messages of Object.values(MESSAGES)) {
      expect(Object.entries(flatten(messages)).filter(([, text]) => !text.trim())).toEqual([]);
    }
  });

  it('writes the product name as {brand}, never the name itself', () => {
    for (const messages of Object.values(MESSAGE_FILES)) {
      expect(Object.entries(flatten(messages)).filter(([, text]) => text.includes(BRAND_NAME))).toEqual([]);
    }
  });

  it('fills the name in every message', () => {
    for (const messages of Object.values(MESSAGES)) {
      expect(Object.entries(flatten(messages)).filter(([, text]) => text.includes('{brand}'))).toEqual([]);
    }
    expect(MESSAGES.sv.nav.tradeloom).toBe(BRAND_NAME);
  });
});

describe('withBrand', () => {
  it('fills nested messages and leaves other values alone', () => {
    expect(withBrand({ a: '{brand}-fält', b: { c: 'Hej {name}, {brand} och {brand}' } }, 'X')).toEqual({
      a: 'X-fält',
      b: { c: 'Hej {name}, X och X' },
    });
  });
});
