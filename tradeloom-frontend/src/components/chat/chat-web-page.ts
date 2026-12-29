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

/** A page's state as a message key (chat.webPages.status.<key>) and its values; the card formats readAt */
export type PageStatus =
  | { key: 'waiting' }
  | { key: 'failed' | 'failedKept'; error: string | null }
  | { key: 'read'; parts: number; readAt: string }
  | { key: 'parts'; parts: number };

export function pageStatus(page: ChatWebPage): PageStatus {
  if (page.status === 'waiting') return { key: 'waiting' };
  if (page.status === 'failed') return { key: page.parts > 0 ? 'failedKept' : 'failed', error: page.error };
  return page.readAt ? { key: 'read', parts: page.parts, readAt: page.readAt } : { key: 'parts', parts: page.parts };
}
