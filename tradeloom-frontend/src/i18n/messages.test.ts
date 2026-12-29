import { describe, expect, it } from 'vitest';
import { MESSAGES } from './messages';

type Tree = { [key: string]: string | Tree };

const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.fromEntries(
    Object.entries(tree).flatMap(([key, value]) =>
      typeof value === 'string' ? [[`${prefix}${key}`, value]] : Object.entries(flatten(value, `${prefix}${key}.`)),
    ),
  );

// The values a message takes ({name}, {count, plural, …}) and its tags (<link>…</link>)
const argumentsOf = (message: string) =>
  [...new Set([...message.matchAll(/\{\s*(\w+)\s*[,}]/g), ...message.matchAll(/<(\w+)>/g)].map((m) => m[0].replace(/[\s,}]/g, '')))].sort();

const english = flatten(MESSAGES.en);

describe('the message files', () => {
  it.each(Object.entries(MESSAGES).filter(([language]) => language !== 'en'))('%s has every English key and no other', (_, messages) => {
    expect(Object.keys(flatten(messages)).sort()).toEqual(Object.keys(english).sort());
  });

  it.each(Object.entries(MESSAGES).filter(([language]) => language !== 'en'))('%s takes the same values and tags in each message', (_, messages) => {
    const other = flatten(messages);
    const differing = Object.keys(english).filter((key) => argumentsOf(english[key]).join() !== argumentsOf(other[key] ?? '').join());
    expect(differing).toEqual([]);
  });

  it('has no empty message', () => {
    for (const messages of Object.values(MESSAGES)) {
      expect(Object.entries(flatten(messages)).filter(([, text]) => !text.trim())).toEqual([]);
    }
  });
});
