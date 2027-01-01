// A web page as text for the bot (docs/design/chatbot.md § 2): what a visitor reads on it,
// without navigation, scripts or markup. Pure helpers; the reading is in page-fetch.ts.

/** At most this many characters in one fact: a short passage the search can rank */
export const PART_LENGTH = 1200;
/** At most this many facts per page; the rest of a very long page is left out */
export const MAX_PARTS = 20;
/** Child sitemaps read from a sitemap index */
export const MAX_CHILD_SITEMAPS = 5;

// Elements whose content is never text a visitor reads as the page's content
const HIDDEN = [
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'iframe',
  'object',
  'canvas',
  'select',
];
// The site's frame, repeated on every page: left out so each page's facts are its own
const FRAME = ['nav', 'header', 'footer', 'aside', 'form', 'dialog'];
// Elements that end a line of text
const BLOCK =
  /<\/?(?:p|div|section|article|main|li|ul|ol|dl|dt|dd|h[1-6]|br|hr|tr|table|blockquote|pre|figcaption|details|summary)\b[^>]*>/gi;

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  shy: '',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  times: '×',
  euro: '€',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  aring: 'å',
  Aring: 'Å',
  auml: 'ä',
  Auml: 'Ä',
  ouml: 'ö',
  Ouml: 'Ö',
  eacute: 'é',
  Eacute: 'É',
  uuml: 'ü',
  Uuml: 'Ü',
  oslash: 'ø',
  Oslash: 'Ø',
  aelig: 'æ',
  AElig: 'Æ',
};

/** HTML character references as text; unknown named ones are kept as written */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi,
    (whole, ref: string) => {
      if (ref[0] === '#') {
        const code =
          ref[1] === 'x' || ref[1] === 'X'
            ? parseInt(ref.slice(2), 16)
            : parseInt(ref.slice(1), 10);
        return code > 0 &&
          code <= 0x10ffff &&
          !(code >= 0xd800 && code <= 0xdfff)
          ? String.fromCodePoint(code)
          : '';
      }
      return NAMED[ref] ?? whole;
    },
  );
}

const removeElements = (html: string, tags: string[]) =>
  tags.reduce(
    (rest, tag) =>
      rest.replace(
        new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'),
        ' ',
      ),
    html,
  );

// The content of the first element of this tag, or null
const firstElement = (html: string, tag: string) =>
  new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*)<\\/${tag}\\s*>`, 'i').exec(
    html,
  )?.[1] ?? null;

const cleanLine = (line: string) =>
  line.replace(/[ \t\f\v\u00a0]+/g, ' ').trim();

// Text a page shows struck through: a price before a sale (`<del>`, `<s>`, `<strike>`, or a
// class such as Tailwind's `line-through`). Kept, but marked, so the bot never reads the old
// price as part of the price (a range "1 250 – 1 750 kr" where the price is 1 250 kr)
const STRUCK_TAG = /<(del|s|strike)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
const STRUCK_CLASS =
  /<([a-z][a-z0-9]*)\b[^>]*\bclass=["'][^"']*\bline-through\b[^"']*["'][^>]*>([\s\S]*?)<\/\1\s*>/gi;

const struckThrough = (_whole: string, _tag: string, inner: string) => {
  const text = decodeEntities(inner.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  return text ? ` [struck through, no longer valid: ${text}] ` : ' ';
};

/** Struck-through text as a marked note, the rest of the markup unchanged */
export function markStruckThrough(html: string): string {
  return html
    .replace(STRUCK_TAG, struckThrough)
    .replace(STRUCK_CLASS, struckThrough);
}

/** Markup as lines of text: tags out, references decoded, empty lines dropped */
function toText(html: string): string {
  return decodeEntities(html.replace(BLOCK, '\n').replace(/<[^>]*>/g, ' '))
    .split(/\r?\n/)
    .map(cleanLine)
    .filter(Boolean)
    .join('\n');
}

/**
 * A page's title and the text a visitor reads on it: its <main> (or <article>) when it has
 * one, otherwise its body without the site's header, navigation and footer.
 */
export function pageText(html: string): { title: string | null; text: string } {
  const withoutHidden = removeElements(
    html.replace(/<!--[\s\S]*?-->/g, ' '),
    HIDDEN,
  );
  const rawTitle =
    firstElement(withoutHidden, 'title') ??
    /<meta\s[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(
      withoutHidden,
    )?.[1] ??
    firstElement(withoutHidden, 'h1');
  const title = rawTitle ? toText(rawTitle).replace(/\n/g, ' ') : '';
  const content =
    firstElement(withoutHidden, 'main') ??
    firstElement(withoutHidden, 'article') ??
    firstElement(withoutHidden, 'body') ??
    withoutHidden;
  return {
    title: title ? title.slice(0, 200) : null,
    text: toText(markStruckThrough(removeElements(content, FRAME))),
  };
}

/** At most this many characters of the site's footer kept with the home page */
export const MAX_FOOTER_LENGTH = 2000;

/**
 * The text of the site's footer (its last <footer>), or '' when it has none. The home page
 * keeps it once: opening hours, the address and contacts are often written only there, and
 * left out of every page's facts with the rest of the frame.
 */
export function footerText(html: string): string {
  const withoutHidden = removeElements(
    html.replace(/<!--[\s\S]*?-->/g, ' '),
    HIDDEN,
  );
  const footers = [
    ...withoutHidden.matchAll(/<footer\b[^>]*>([\s\S]*?)<\/footer\s*>/gi),
  ];
  const last = footers.at(-1)?.[1];
  if (!last) return '';
  return toText(
    markStruckThrough(removeElements(last, ['form', 'dialog'])),
  ).slice(0, MAX_FOOTER_LENGTH);
}

/**
 * A page's text as kept, at most maxLength characters: the home page (the address without a
 * path) with the site's footer at its end, unless its text already holds it. A long home page
 * gives up its last parts for the footer, so textParts keeps it within MAX_PARTS.
 */
export function withHomeFooter(
  url: string,
  text: string,
  html: string,
  maxLength = MAX_PARTS * PART_LENGTH,
): string {
  const footer = new URL(url).pathname === '/' ? footerText(html) : '';
  if (!footer || text.includes(footer)) return text.slice(0, maxLength);
  const note = `The site's footer:\n${footer}`;
  const kept = textParts(text)
    .slice(0, MAX_PARTS - textParts(note).length)
    .join('\n')
    .slice(0, maxLength - note.length - 1);
  return kept ? `${kept}\n${note}` : note;
}

/**
 * A page's text in parts of at most PART_LENGTH characters, split between lines (a longer
 * line between words), at most MAX_PARTS
 */
export function textParts(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  const push = () => {
    if (current) parts.push(current);
    current = '';
  };
  const pieces = text
    .split('\n')
    .flatMap((line) =>
      line.length <= PART_LENGTH ? [line] : splitWords(line),
    );
  for (const piece of pieces) {
    if (parts.length >= MAX_PARTS) break;
    if (current && current.length + 1 + piece.length > PART_LENGTH) push();
    current = current ? `${current}\n${piece}` : piece;
  }
  if (parts.length < MAX_PARTS) push();
  return parts;
}

function splitWords(line: string): string[] {
  const pieces: string[] = [];
  let current = '';
  for (const word of line.split(' ')) {
    const fitted = word.slice(0, PART_LENGTH);
    if (current && current.length + 1 + fitted.length > PART_LENGTH) {
      pieces.push(current);
      current = '';
    }
    current = current ? `${current} ${fitted}` : fitted;
  }
  if (current) pieces.push(current);
  return pieces;
}

/** A sitemap's addresses: pages from a <urlset>, child sitemaps from a <sitemapindex> */
export function sitemapUrls(xml: string): {
  pages: string[];
  sitemaps: string[];
} {
  const locs = [...xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)].map(
    (match) =>
      decodeEntities(match[1].replace(/^<!\[CDATA\[|\]\]>$/g, '')).trim(),
  );
  return /<sitemapindex\b/i.test(xml)
    ? { pages: [], sitemaps: locs }
    : { pages: locs, sitemaps: [] };
}

/** An address as kept: without its #fragment */
export function pageAddress(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  return parsed.toString();
}
