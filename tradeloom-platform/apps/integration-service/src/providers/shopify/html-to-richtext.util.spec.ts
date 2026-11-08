import { htmlToShopifyRichText, RichTextNode } from './html-to-richtext.util';

const text = (value: string, marks: Partial<RichTextNode> = {}) => ({
  type: 'text',
  ...marks,
  value,
});
const paragraph = (...children: object[]) => ({ type: 'paragraph', children });
const root = (...children: object[]) => ({ type: 'root', children });
const convert = (html: string) => htmlToShopifyRichText(html);

describe('htmlToShopifyRichText', () => {
  it('returns an empty root for empty input', () => {
    expect(convert('')).toEqual(root());
    expect(convert(undefined as unknown as string)).toEqual(root());
  });

  it('converts paragraphs and headings, decoding entities', () => {
    expect(convert('<h2>Laga skärm</h2><p>Snabbt &amp; säkert</p>')).toEqual(
      root(
        { type: 'heading', level: 2, children: [text('Laga skärm')] },
        paragraph(text('Snabbt & säkert')),
      ),
    );
  });

  it('wraps text outside a block in a paragraph', () => {
    expect(convert('plain text')).toEqual(root(paragraph(text('plain text'))));
  });

  it('drops empty paragraphs and whitespace between blocks', () => {
    expect(convert('<p></p>\n<p> </p>\n<p>a</p>')).toEqual(
      root(paragraph(text('a'))),
    );
  });

  it('marks bold, italic and underline text', () => {
    expect(
      convert('<p><b>a</b><strong>b</strong><i>c</i><em>d</em><u>e</u></p>'),
    ).toEqual(
      root(
        paragraph(
          text('a', { bold: true }),
          text('b', { bold: true }),
          text('c', { italic: true }),
          text('d', { italic: true }),
          text('e', { underline: true }),
        ),
      ),
    );
  });

  it('keeps the space between two marked words', () => {
    expect(
      convert('<p><strong>Snabb</strong> <em>reparation</em></p>'),
    ).toEqual(
      root(
        paragraph(
          text('Snabb', { bold: true }),
          text(' '),
          text('reparation', { italic: true }),
        ),
      ),
    );
  });

  it('combines nested marks', () => {
    expect(convert('<p><strong>a <em>b</em></strong></p>')).toEqual(
      root(
        paragraph(
          text('a ', { bold: true }),
          text('b', { bold: true, italic: true }),
        ),
      ),
    );
  });

  it('converts links with url and title, also inside bold text', () => {
    expect(
      convert(
        '<p><strong>Ring <a href="/kontakt" title="Kontakt">oss</a></strong></p>',
      ),
    ).toEqual(
      root(
        paragraph(text('Ring ', { bold: true }), {
          type: 'link',
          url: '/kontakt',
          title: 'Kontakt',
          children: [text('oss', { bold: true })],
        }),
      ),
    );
  });

  it('puts a link outside a block into a paragraph', () => {
    expect(convert('<a href="/x">x</a> och mer')).toEqual(
      root(
        paragraph(
          { type: 'link', url: '/x', children: [text('x')] },
          text(' och mer'),
        ),
      ),
    );
  });

  it('turns <br> into a line break inside the text', () => {
    expect(convert('<p>rad 1<br>rad 2</p>')).toEqual(
      root(paragraph(text('rad 1\nrad 2'))),
    );
    expect(convert('<p><strong>a</strong><br/><strong>b</strong></p>')).toEqual(
      root(
        paragraph(
          text('a', { bold: true }),
          text('\n'),
          text('b', { bold: true }),
        ),
      ),
    );
  });

  it('converts ordered, unordered and nested lists', () => {
    expect(
      convert('<ol><li>a</li></ol><ul><li>b<ul><li>c</li></ul></li></ul>'),
    ).toEqual(
      root(
        {
          type: 'list',
          listType: 'ordered',
          children: [{ type: 'list-item', children: [text('a')] }],
        },
        {
          type: 'list',
          listType: 'unordered',
          children: [
            {
              type: 'list-item',
              children: [
                text('b'),
                {
                  type: 'list',
                  listType: 'unordered',
                  children: [{ type: 'list-item', children: [text('c')] }],
                },
              ],
            },
          ],
        },
      ),
    );
  });

  it('reads Quill bullet lists and drops its ql-ui spans', () => {
    // As stored by the page editor, unquoted attributes included
    const html =
      '<ol><li data-list=bullet><span class=ql-ui contenteditable=false></span><strong>Tunna skal:</strong> lätta</li>' +
      '<li data-list="bullet"><span class="ql-ui" contenteditable="false"></span>b</li></ol>';
    expect(convert(html)).toEqual(
      root({
        type: 'list',
        listType: 'unordered',
        children: [
          {
            type: 'list-item',
            children: [text('Tunna skal:', { bold: true }), text(' lätta')],
          },
          { type: 'list-item', children: [text('b')] },
        ],
      }),
    );
    expect(convert('<ol><li data-list="ordered">a</li></ol>')).toMatchObject(
      root({ type: 'list', listType: 'ordered' }),
    );
  });

  it('keeps the text of tags without a rich text equivalent', () => {
    expect(convert('<p>a<code>b</code><span>c</span></p>')).toEqual(
      root(paragraph(text('a'), text('b'), text('c'))),
    );
  });

  it('never nests a paragraph inside a paragraph', () => {
    expect(convert('<div><p>x</p><p>y</p></div><div>z</div>')).toEqual(
      root(paragraph(text('x')), paragraph(text('y')), paragraph(text('z'))),
    );
    expect(convert('<ul><li><p>x</p></li></ul>')).toEqual(
      root({
        type: 'list',
        listType: 'unordered',
        children: [{ type: 'list-item', children: [text('x')] }],
      }),
    );
  });

  it('drops scripts, styles and empty marks', () => {
    expect(
      convert(
        '<h2>T</h2><script>alert(1)</script><style>p{}</style><p><strong></strong>x</p>',
      ),
    ).toEqual(
      root(
        { type: 'heading', level: 2, children: [text('T')] },
        paragraph(text('x')),
      ),
    );
  });
});
