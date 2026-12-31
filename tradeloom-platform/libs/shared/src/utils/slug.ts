import { slugifyWithLocale } from 'simply-slugy';

/** URL-safe slug from a display name (Swedish transliteration: å/ä/ö → a/a/o). */
export function toSlug(name: string): string {
  return slugifyWithLocale(name, 'sv');
}

/**
 * The first of `base`, `base-2`, `base-3`, … not in `taken` (a shop's address made from its
 * name at signup, docs/design/dashboard-redesign.md → Signup changes)
 */
export function firstFreeSlug(base: string, taken: readonly string[]): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  let number = 2;
  while (used.has(`${base}-${number}`)) number += 1;
  return `${base}-${number}`;
}
