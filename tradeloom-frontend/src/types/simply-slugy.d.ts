declare module 'simply-slugy' {
  /**
   * Converts text into a URL-friendly slug
   * @param input - The text to convert
   * @returns The slug
   */
  export function slugify(input: string): string;

  /**
   * Converts a slug back to readable text
   * @param slug - The slug to convert
   * @returns The readable text
   */
  export function deslugify(slug: string): string;

  /**
   * Checks if a string is a valid slug
   * @param slug - The string to check
   * @returns True if valid slug, false otherwise
   */
  export function isValidSlug(slug: string): boolean;

  /**
   * Custom character mapping for slug conversion
   * @param input - The text to convert
   * @param customMap - Custom character mappings
   * @returns The slug
   */
  export function customSlugify(input: string, customMap: Record<string, string>): string;

  /**
   * Generates slugs with language-based transliteration
   * @param input - The text to convert
   * @param locale - The locale code (e.g., 'sv' for Swedish, 'de' for German)
   * @returns The slug with transliteration applied
   */
  export function slugifyWithLocale(input: string, locale: string): string;

  /**
   * Transliteration mappings for different languages
   */
  export const transliterations: Record<string, Record<string, string>>;
}

