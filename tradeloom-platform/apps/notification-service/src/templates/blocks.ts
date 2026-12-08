import { escapeHtml } from '@app/shared';
import type { Shop } from '../shop.service';

/**
 * An email's content as blocks of plain text, rendered once as HTML (every value
 * escaped) and once as plain text, so the two versions never drift apart.
 */
export type Block =
  | { p: string; bold?: boolean }
  | { heading: string }
  | { lines: string[] }
  | { steps: string[] }
  | { link: string; url: string };

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const blockHtml = (block: Block): string => {
  if ('heading' in block) {
    return `<h2 style="font-size:17px;margin:24px 0 8px">${escapeHtml(block.heading)}</h2>`;
  }
  if ('lines' in block) {
    return `<p style="margin:0 0 16px">${block.lines.map(escapeHtml).join('<br>')}</p>`;
  }
  if ('steps' in block) {
    const items = block.steps.map(
      (step) => `<li style="margin:0 0 6px">${escapeHtml(step)}</li>`,
    );
    return `<ol style="margin:0 0 16px;padding-left:20px">${items.join('')}</ol>`;
  }
  if ('link' in block) {
    return `<p style="margin:0 0 16px"><a href="${escapeHtml(block.url)}">${escapeHtml(block.link)}</a></p>`;
  }
  const text = escapeHtml(block.p);
  return `<p style="margin:0 0 16px">${block.bold ? `<strong>${text}</strong>` : text}</p>`;
};

const blockText = (block: Block): string => {
  if ('heading' in block) return block.heading;
  if ('lines' in block) return block.lines.join('\n');
  if ('steps' in block)
    return block.steps.map((step, index) => `${index + 1}. ${step}`).join('\n');
  if ('link' in block) return `${block.link}: ${block.url}`;
  return block.p;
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

export function renderBlocks(
  shop: Shop,
  subject: string,
  blocks: Block[],
): RenderedEmail {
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
