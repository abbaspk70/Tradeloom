// simply-slugy ships no type declarations; only what the backend uses (see utils/slug.ts)
declare module 'simply-slugy' {
  /** Slug with language-based transliteration (e.g. 'sv': å/ä/ö → a/a/o) */
  export function slugifyWithLocale(input: string, locale: string): string;
}
