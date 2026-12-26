/**
 * The bot's reply as the widget shows it (public/chat-widget.js: formatted, inline,
 * shortAddress; a plain script without a build, so the same rules are kept there too):
 * paragraphs (blank lines), "- " and "1. " lists, headings shown bold, **bold**,
 * [text](address) and bare web addresses. Rendered as React elements, never as HTML.
 */
export type ReplyInline =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; children: ReplyInline[] }
  | { kind: 'link'; href: string; label: string };

export type ReplyBlock =
  | { kind: 'p'; lines: ReplyInline[][] }
  | { kind: 'ul' | 'ol'; items: ReplyInline[][] };

/** A web address as a visitor reads it: host and path, the middle left out when long */
export function shortAddress(href: string): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  const host = url.host.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  const whole = host + path;
  if (whole.length <= 40) return whole;
  let last = path.split('/').pop() ?? '';
  if (last.length > 24) last = `${last.slice(0, 23)}…`;
  return `${host}/…/${last}`;
}

const INLINE =
  /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+?)\*\*|(https?:\/\/[^\s<>"'()\]]+)/g;

export function replyInline(text: string): ReplyInline[] {
  const parts: ReplyInline[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const previous = parts.at(-1);
    if (previous?.kind === 'text') previous.text += value;
    else parts.push({ kind: 'text', text: value });
  };
  let at = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, label, labelled, bold, bare] = match;
    const index = match.index ?? 0;
    pushText(text.slice(at, index));
    if (label && labelled) {
      parts.push({ kind: 'link', href: labelled, label });
    } else if (bold) {
      parts.push({ kind: 'bold', children: replyInline(bold) });
    } else if (bare) {
      // A sentence's full stop or comma after an address is not part of it
      const address = bare.replace(/[.,;:!?]+$/, '');
      parts.push({ kind: 'link', href: address, label: shortAddress(address) });
      pushText(bare.slice(address.length));
    }
    at = index + whole.length;
  }
  pushText(text.slice(at));
  return parts;
}

export function replyBlocks(text: string): ReplyBlock[] {
  const blocks: ReplyBlock[] = [];
  let open: ReplyBlock | null = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) {
      open = null;
      continue;
    }
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const item = bullet ?? numbered;
    if (item) {
      const kind = bullet ? 'ul' : 'ol';
      if (!open || open.kind !== kind) {
        open = { kind, items: [] };
        blocks.push(open);
      }
      open.items.push(replyInline(item[1]));
      continue;
    }
    if (!open || open.kind !== 'p') {
      open = { kind: 'p', lines: [] };
      blocks.push(open);
    }
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    open.lines.push(
      heading ? [{ kind: 'bold', children: replyInline(heading[1]) }] : replyInline(line),
    );
  }
  return blocks;
}
