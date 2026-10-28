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

    // Convert DOM to Shopify rich text format
    const result = elementToObj(body);

    // Post-process to ensure valid Shopify rich text structure
    return postProcessRichText(result);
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

/**
 * Convert DOM element to Shopify rich text object
 */
function elementToObj(element: Element): RichTextNode {
  let obj: RichTextNode = { type: '' };
  let loop = true;

  // Drop style and script elements
  if (['style', 'script'].includes(element.tagName.toLowerCase())) {
    return { type: 'text', value: '' };
  }

  if (element.tagName.toLowerCase() === 'body') {
    obj = { type: 'root' };
  } else {
    switch (element.tagName.toLowerCase()) {
      case 'h1':
        obj = { type: 'heading', level: 1 };
        break;
      case 'h2':
        obj = { type: 'heading', level: 2 };
        break;
      case 'h3':
        obj = { type: 'heading', level: 3 };
        break;
      case 'h4':
        obj = { type: 'heading', level: 4 };
        break;
      case 'h5':
        obj = { type: 'heading', level: 5 };
        break;
      case 'h6':
        obj = { type: 'heading', level: 6 };
        break;
      case 'p':
        obj = { type: 'paragraph' };
        break;
      case 'a':
        obj = { type: 'link' };
        break;
      case 'ol':
        obj = { type: 'list', listType: 'ordered' };
        break;
      case 'ul':
        obj = { type: 'list', listType: 'unordered' };
        break;
      case 'li':
        obj = { type: 'list-item' };
        break;
      case 'b':
      case 'strong':
        obj = { type: 'text', bold: true, value: element.textContent || '' };
        loop = false;
        break;
      case 'i':
      case 'em':
        obj = { type: 'text', italic: true, value: element.textContent || '' };
        loop = false;
        break;
      case 'u':
        obj = {
          type: 'text',
          underline: true,
          value: element.textContent || '',
        };
        loop = false;
        break;
      case 'div':
        // Treat div as paragraph
        obj = { type: 'paragraph' };
        break;
      case 'span':
        // Spans are inline - we need to process their children and return them directly
        // This is handled specially to avoid wrapping in paragraphs
        obj = { type: '__inline__' };
        break;
      default:
        obj = { type: 'paragraph' };
        break;
    }
  }

  if (loop) {
    // Only hyperlinks get attributes
    if (element.attributes && obj.type === 'link') {
      const href = element.getAttribute('href');
      const title = element.getAttribute('title');
      if (href) obj.url = href;
      if (title) obj.title = title;
    }

    obj.children = [];

    for (const subElement of element.childNodes) {
      if (subElement.nodeType === subElement.TEXT_NODE) {
        const textContent = subElement.textContent;
        if (textContent && textContent.trim().length > 0) {
          obj.children.push({ type: 'text', value: textContent });
        }
      } else if (subElement.nodeType === subElement.ELEMENT_NODE) {
        const childObj = elementToObj(subElement as Element);
        if (childObj && childObj.type) {
          const isEmptyContainer =
            !childObj.value &&
            Array.isArray(childObj.children) &&
            childObj.children.length === 0;
          if (!isEmptyContainer) {
            obj.children.push(childObj);
          }
        }
      }
    }
  }

  return obj;
}

/**
 * Post-process rich text to ensure valid Shopify structure
 * - Remove __inline__ wrapper nodes and flatten their children
 * - Ensure all text nodes at root level are wrapped in paragraphs
 */
function postProcessRichText(node: RichTextNode): RichTextNode {
  if (!node.children || node.children.length === 0) {
    return node;
  }

  const processedChildren: RichTextNode[] = [];

  for (const child of node.children) {
    if (child.type === '__inline__') {
      // Flatten inline container - add its children directly
      if (child.children) {
        for (const grandChild of child.children) {
          processedChildren.push(postProcessRichText(grandChild));
        }
      }
    } else {
      processedChildren.push(postProcessRichText(child));
    }
  }

  // For root nodes, ensure text nodes are wrapped in paragraphs
  if (node.type === 'root') {
    const wrappedChildren: RichTextNode[] = [];
    let currentParagraph: RichTextNode | null = null;

    for (const child of processedChildren) {
      if (child.type === 'text') {
        // Text at root level needs to be wrapped in a paragraph
        if (!currentParagraph) {
          currentParagraph = { type: 'paragraph', children: [] };
        }
        currentParagraph.children!.push(child);
      } else {
        // Non-text node - flush any current paragraph first
        if (currentParagraph) {
          wrappedChildren.push(currentParagraph);
          currentParagraph = null;
        }
        wrappedChildren.push(child);
      }
    }

    // Flush any remaining paragraph
    if (currentParagraph) {
      wrappedChildren.push(currentParagraph);
    }

    return { ...node, children: wrappedChildren };
  }

  return { ...node, children: processedChildren };
}
