import { escapeHtml, fillPlaceholders } from '@app/shared';
import type { Shop } from '../shop.service';

/**
 * An email text as the shop writes it (Settings → Emails): plain text with `{name}`
 * placeholders. A blank line starts a block; a block of one "## " line is a heading,
 * a block whose lines all start "1. ", "2. "… a numbered list, a one-line block in
 * **…** a bold paragraph, anything else a paragraph that keeps its line breaks.
 * Rendered once as HTML (every value escaped, addresses made links) and once as plain
 * text, so the two versions never drift apart.
 */
export interface EmailText {
  subject: string;
  body: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** What a placeholder becomes; a multi-line value (devices) adds lines to its paragraph */
export type EmailValues = Record<string, string>;

type Block =
  | { lines: string[]; bold: boolean }
  | { heading: string }
  | { steps: string[] };

const STEP = /^\d+\.\s+/;

/** The structure first, so a value that looks like markup ("## …") stays text */
export function parseBody(body: string): Block[] {
  return body
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((chunk) =>
      chunk
        .split('\n')
        .map((line) => line.trimEnd())
        .filter((line) => line.trim()),
    )
    .filter((lines) => lines.length > 0)
    .map((lines): Block => {
      const [first] = lines;
      if (lines.length === 1 && first.startsWith('## ')) {
        return { heading: first.slice(3).trim() };
      }
      if (lines.every((line) => STEP.test(line))) {
        return { steps: lines.map((line) => line.replace(STEP, '')) };
      }
      const bold = /^\*\*(.+)\*\*$/.exec(first.trim());
      if (lines.length === 1 && bold) return { lines: [bold[1]], bold: true };
      return { lines, bold: false };
    });
}

/** One line: for the subject, headings and list items */
const fillLine = (text: string, values: EmailValues) =>
  fillPlaceholders(text, values).replace(/\s*\n\s*/g, ', ');

// A line left empty by its values (no note to the customer) goes, and so does a block
const fillBlock = (block: Block, values: EmailValues): Block | null => {
  if ('heading' in block) {
    const heading = fillLine(block.heading, values).trim();
    return heading ? { heading } : null;
  }
  if ('steps' in block) {
    const steps = block.steps
      .map((step) => fillLine(step, values).trim())
      .filter(Boolean);
    return steps.length > 0 ? { steps } : null;
  }
  const lines = block.lines
    .flatMap((line) => fillPlaceholders(line, values).split('\n'))
    .map((line) => line.trimEnd())
    .filter((line) => line.trim());
  return lines.length > 0 ? { lines, bold: block.bold } : null;
};

// Trailing punctuation ends a sentence, not the address
const URL_PATTERN = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/g;

/** Escaped text with its addresses as links */
const htmlText = (text: string) =>
  escapeHtml(text).replace(URL_PATTERN, (url) => `<a href="${url}">${url}</a>`);

const blockHtml = (block: Block): string => {
  if ('heading' in block) {
    return `<h2 style="font-size:17px;margin:24px 0 8px">${htmlText(block.heading)}</h2>`;
  }
  if ('steps' in block) {
    const items = block.steps.map(
      (step) => `<li style="margin:0 0 6px">${htmlText(step)}</li>`,
    );
    return `<ol style="margin:0 0 16px;padding-left:20px">${items.join('')}</ol>`;
  }
  const text = block.lines.map(htmlText).join('<br>');
  return `<p style="margin:0 0 16px">${block.bold ? `<strong>${text}</strong>` : text}</p>`;
};

const blockText = (block: Block): string => {
  if ('heading' in block) return block.heading;
  if ('steps' in block) {
    return block.steps.map((step, index) => `${index + 1}. ${step}`).join('\n');
  }
  return block.lines.join('\n');
};

/** The shop's footer: name, website (without https://), e-mail, phone */
export const footerLine = (shop: Shop): string =>
  [
    shop.name,
    shop.website?.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    shop.email,
    shop.phone,
  ]
    .filter((part): part is string => !!part)
    .join(' · ');

/** The shop's text with its values, in Tradeloom's layout: the shop's name, the text, the footer */
export function renderText(
  shop: Shop,
  template: EmailText,
  values: EmailValues,
): RenderedEmail {
  const subject = fillLine(template.subject, values);
  const blocks = parseBody(template.body)
    .map((block) => fillBlock(block, values))
    .filter((block): block is Block => block !== null);
  const footer = footerLine(shop);
  const html = [
    `<!DOCTYPE html><html lang="${escapeHtml(shop.locale.slice(0, 2))}"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>`,
    '<body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222">',
    '<div style="max-width:600px;margin:0 auto;background:#fff;padding:32px;border-radius:8px">',
    `<p style="margin:0 0 24px;font-size:20px;font-weight:bold">${escapeHtml(shop.name)}</p>`,
    ...blocks.map(blockHtml),
    `<p style="margin:32px 0 0;padding-top:16px;border-top:1px solid #ddd;font-size:13px;color:#666">${escapeHtml(footer)}</p>`,
    '</div></body></html>',
  ].join('');
  const text = [...blocks.map(blockText), '--', footer].join('\n\n');
  return { subject, html, text };
}
