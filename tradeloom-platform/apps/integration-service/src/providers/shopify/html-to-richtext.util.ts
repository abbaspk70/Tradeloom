/**
 * Shopify Rich Text JSON Converter
 * Converts HTML content to Shopify's rich_text_field JSON format
 * Based on working implementation from: https://gist.github.com/edmeehan/b47642f8972e5df3a0e8460aa3a80a87
 */

import { JSDOM } from 'jsdom';
import { Logger } from '@nestjs/common';
import { getErrorMessage } from '@app/shared';

const logger = new Logger('HtmlToRichText');

export interface RichTextNode {
  type: string;
  value?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  level?: number;
  listType?: 'ordered' | 'unordered';
  url?: string;
  title?: string;
  children?: RichTextNode[];
}

/**
 * Convert HTML string to Shopify rich text JSON format
 */
export function htmlToShopifyRichText(html: string): RichTextNode {
  if (!html || typeof html !== 'string') {
    return {
      type: 'root',
      children: [],
    };
  }

  try {
    // Clean up HTML and handle edge cases
    let cleanHtml = html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<b>/gi, '<strong>')
      .replace(/<\/b>/gi, '</strong>');

    // Remove Quill.js UI elements (ql-ui spans with contenteditable=false)
    cleanHtml = cleanHtml.replace(
      /<span[^>]*class=["']?ql-ui["']?[^>]*>.*?<\/span>/gi,
      '',
    );

    // Create a DOM from the HTML
    const dom = new JSDOM(`<body>${cleanHtml}</body>`);
    const body = dom.window.document.body;

    // Pre-process Quill.js list format: group consecutive <li> with data-list attribute into proper lists
    preprocessQuillLists(body);

    return { type: 'root', children: blockChildren(body) };
  } catch (error) {
    logger.warn(
      `Error converting HTML to Shopify rich text: ${getErrorMessage(error)}`,
    );
    // Fallback: return plain text
    return {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'text',
              value: html.replace(/<[^>]*>/g, ''),
            },
          ],
        },
      ],
    };
  }
}

/**
 * Pre-process Quill.js list format
 * Quill uses <ol> with <li data-list="bullet"> for bullet lists
 * We need to convert these to proper <ul> lists
 */
function preprocessQuillLists(body: Element): void {
  const doc = body.ownerDocument;
  if (!doc) return;

  // Find all <ol> elements that contain <li data-list="bullet">
  const olElements = body.querySelectorAll('ol');
  for (const ol of olElements) {
    const bulletItems = ol.querySelectorAll('li[data-list="bullet"]');
    if (bulletItems.length > 0) {
      // Convert this <ol> to <ul>
      const ul = doc.createElement('ul');
      // Move all children to the new ul
      while (ol.firstChild) {
        const child = ol.firstChild;
        // Remove the data-list attribute from li elements
        if (
          child instanceof doc.defaultView!.Element &&
          child.tagName.toLowerCase() === 'li'
        ) {
          child.removeAttribute('data-list');
        }
        ul.appendChild(child);
      }
      // Replace ol with ul
      ol.parentNode?.replaceChild(ul, ol);
    }
  }
}

type Marks = Pick<RichTextNode, 'bold' | 'italic' | 'underline'>;

const HEADING_LEVELS: Record<string, number> = {
  h1: 1,
  h2: 2,
  h3: 3,
  h4: 4,
  h5: 5,
  h6: 6,
};

const MARK_TAGS: Record<string, Marks> = {
  strong: { bold: true },
  b: { bold: true },
  em: { italic: true },
  i: { italic: true },
  u: { underline: true },
};

const DROPPED_TAGS = new Set(['script', 'style']);

/** Containers that hold paragraphs; any other unknown tag is inline (span, code, sup, ...) */
const BLOCK_CONTAINER_TAGS = new Set([
  'div',
  'section',
  'article',
  'header',
  'footer',
  'aside',
  'main',
  'nav',
  'blockquote',
  'pre',
  'figure',
  'address',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
]);

const tagOf = (element: Element): string => element.tagName.toLowerCase();

const isElement = (node: Node): node is Element =>
  node.nodeType === node.ELEMENT_NODE;

const isBlock = (tag: string): boolean =>
  tag === 'p' ||
  tag === 'ul' ||
  tag === 'ol' ||
  tag === 'li' ||
  tag in HEADING_LEVELS ||
  BLOCK_CONTAINER_TAGS.has(tag);

const isBlankText = (node: RichTextNode): boolean =>
  node.type === 'text' && !(node.value ?? '').trim();

/**
 * Shopify accepts only paragraphs, headings and lists at the root, and only text and
 * links inside them; inline content outside a block is gathered into a paragraph.
 */
function blockChildren(container: Element): RichTextNode[] {
  const blocks: RichTextNode[] = [];
  let pendingInline: RichTextNode[] = [];

  const flushParagraph = () => {
    const children = trimBlankEnds(pendingInline);
    if (children.length > 0) blocks.push({ type: 'paragraph', children });
    pendingInline = [];
  };
  const pushBlock = (block: RichTextNode) => {
    if (block.children && block.children.length > 0) blocks.push(block);
  };

  for (const child of container.childNodes) {
    if (!isElement(child)) {
      pendingInline.push(...inlineNodes(child, {}));
      continue;
    }
    const tag = tagOf(child);
    if (DROPPED_TAGS.has(tag)) continue;
    if (!isBlock(tag)) {
      pendingInline.push(...inlineNodes(child, {}));
      continue;
    }

    flushParagraph();
    if (tag in HEADING_LEVELS) {
      pushBlock({
        type: 'heading',
        level: HEADING_LEVELS[tag],
        children: trimBlankEnds(inlineNodes(child, {})),
      });
    } else if (tag === 'ul' || tag === 'ol') {
      pushBlock(list(child));
    } else if (
      BLOCK_CONTAINER_TAGS.has(tag) &&
      [...child.children].some((grandChild) => isBlock(tagOf(grandChild)))
    ) {
      // A wrapper around paragraphs: its blocks belong to this level
      blocks.push(...blockChildren(child));
    } else {
      pushBlock({
        type: 'paragraph',
        children: trimBlankEnds(inlineNodes(child, {})),
      });
    }
  }
  flushParagraph();
  return blocks;
}

function list(element: Element): RichTextNode {
  const items: RichTextNode[] = [];
  for (const child of element.childNodes) {
    // Whitespace between items is markup layout, not content
    const children = isElement(child)
      ? listItemChildren(child)
      : trimBlankEnds(inlineNodes(child, {}));
    if (children.length > 0) items.push({ type: 'list-item', children });
  }
  return {
    type: 'list',
    listType: tagOf(element) === 'ol' ? 'ordered' : 'unordered',
    children: items,
  };
}

/** An item's text and links, with a nested list kept as a list */
function listItemChildren(item: Element): RichTextNode[] {
  const children: RichTextNode[] = [];
  for (const child of item.childNodes) {
    if (isElement(child) && ['ul', 'ol'].includes(tagOf(child))) {
      const nested = list(child);
      if (nested.children!.length > 0) children.push(nested);
    } else {
      children.push(...inlineNodes(child, {}));
    }
  }
  return trimBlankEnds(children);
}

/**
 * Text and links of a node, each text carrying every mark of the tags around it
 * (`<strong><em>x</em></strong>` is bold and italic, a link inside bold stays a link).
 * Tags without a rich text equivalent (span, code, a paragraph inside a list item)
 * keep their text.
 */
function inlineNodes(node: Node, marks: Marks): RichTextNode[] {
  if (!isElement(node)) {
    const value = node.nodeType === node.TEXT_NODE ? node.textContent : '';
    return value ? [{ type: 'text', ...marks, value }] : [];
  }
  const tag = tagOf(node);
  if (DROPPED_TAGS.has(tag)) return [];

  const childMarks = { ...marks, ...MARK_TAGS[tag] };
  const children = [...node.childNodes].flatMap((child) =>
    inlineNodes(child, childMarks),
  );
  if (tag !== 'a') return children;

  const link: RichTextNode = { type: 'link' };
  const href = node.getAttribute('href');
  const title = node.getAttribute('title');
  if (href) link.url = href;
  if (title) link.title = title;
  link.children = trimBlankEnds(children);
  return link.children.length > 0 ? [link] : [];
}

/**
 * Drops whitespace-only text at the start and end of a block. Between two inline
 * nodes it is kept: it is the space in "<strong>a</strong> <em>b</em>".
 */
function trimBlankEnds(nodes: RichTextNode[]): RichTextNode[] {
  let start = 0;
  let end = nodes.length;
  while (start < end && isBlankText(nodes[start])) start++;
  while (end > start && isBlankText(nodes[end - 1])) end--;
  return nodes.slice(start, end);
}
