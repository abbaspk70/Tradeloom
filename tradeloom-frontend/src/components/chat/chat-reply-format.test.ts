import { describe, expect, it } from 'vitest';
import { replyBlocks, replyInline, shortAddress } from './chat-reply-format';

describe('replyInline', () => {
  it('reads bold, labelled links and bare addresses; the rest stays text', () => {
    expect(
      replyInline('**Standard:** 799 kr, se [villkoren](https://example.com/terms) eller https://shop.se/a. <b>x</b>'),
    ).toEqual([
      { kind: 'bold', children: [{ kind: 'text', text: 'Standard:' }] },
      { kind: 'text', text: ' 799 kr, se ' },
      { kind: 'link', href: 'https://example.com/terms', label: 'villkoren' },
      { kind: 'text', text: ' eller ' },
      { kind: 'link', href: 'https://shop.se/a', label: 'shop.se/a' },
      { kind: 'text', text: '. <b>x</b>' },
    ]);
  });

  it('leaves a lone asterisk alone', () => {
    expect(replyInline('2 * 3 = 6')).toEqual([{ kind: 'text', text: '2 * 3 = 6' }]);
  });
});

describe('replyBlocks', () => {
  it('splits paragraphs, bullet and numbered lists', () => {
    const blocks = replyBlocks('Tre alternativ:\n\n- **A:** 1 kr\n- B\n\n1. Kom in\n2. Hämta\nRad två\n## Rubrik');
    expect(blocks.map((block) => block.kind)).toEqual(['p', 'ul', 'ol', 'p']);
    expect(blocks[1]).toMatchObject({ kind: 'ul', items: [expect.any(Array), [{ kind: 'text', text: 'B' }]] });
    expect(blocks[2]).toMatchObject({ kind: 'ol', items: [[{ kind: 'text', text: 'Kom in' }], [{ kind: 'text', text: 'Hämta' }]] });
    expect(blocks[3]).toEqual({
      kind: 'p',
      lines: [[{ kind: 'text', text: 'Rad två' }], [{ kind: 'bold', children: [{ kind: 'text', text: 'Rubrik' }] }]],
    });
  });

  it('keeps line breaks within a paragraph', () => {
    expect(replyBlocks('Hej\nHur mår du?')).toEqual([
      { kind: 'p', lines: [[{ kind: 'text', text: 'Hej' }], [{ kind: 'text', text: 'Hur mår du?' }]] },
    ]);
  });
});

describe('shortAddress', () => {
  it('keeps short addresses whole, without www and a trailing slash', () => {
    expect(shortAddress('https://www.phoneneed.se/pages/kontakt/')).toBe('phoneneed.se/pages/kontakt');
  });

  it('leaves the middle out of long ones', () => {
    expect(shortAddress('https://phoneneed.se/pages/repairs/iphone-11-skarmbyte-standard-extra')).toBe(
      'phoneneed.se/…/iphone-11-skarmbyte-sta…',
    );
  });
});
