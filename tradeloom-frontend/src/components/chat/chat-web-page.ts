import type { ChatWebPage } from '@/types';

/** Addresses typed one per line (or separated by spaces): the https ones, and the rest */
export function pageAddresses(text: string): { urls: string[]; invalid: string[] } {
  const urls: string[] = [];
  const invalid: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let isHttps = false;
    try {
      isHttps = new URL(word).protocol === 'https:';
    } catch {
      isHttps = false;
    }
    if (!isHttps) invalid.push(word);
    else if (!urls.includes(word)) urls.push(word);
  }
  return { urls, invalid };
}

const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** A page's state in a few words */
export function pageStatusText(page: ChatWebPage): string {
  if (page.status === 'waiting') return 'Waiting to be read…';
  if (page.status === 'failed') {
    const kept = page.parts > 0 ? ` (the bot keeps the text read before)` : '';
    return `Not read: ${page.error ?? 'unknown reason'}${kept}`;
  }
  const parts = page.parts === 1 ? '1 part' : `${page.parts} parts`;
  return page.readAt ? `Read ${dateText(page.readAt)} · ${parts}` : parts;
}
