import { slugifyWithLocale } from 'simply-slugy';

/** URL-safe slug from a display name (Swedish transliteration: å/ä/ö → a/a/o). */
export function toSlug(name: string): string {
  return slugifyWithLocale(name, 'sv');
}
