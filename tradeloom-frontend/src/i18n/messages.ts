import { BRAND_NAME, BRAND_PLACEHOLDER } from '@tradeloom/brand';
import type { UiLanguage } from '@tradeloom/contracts';
import en from './messages/en.json';
import sv from './messages/sv.json';

/**
 * The dashboard's texts, one file per language (docs/design/languages.md). English names
 * the keys every language has (messages.test.ts checks the others against it); a key names
 * the meaning, never the English words. Terms follow docs/design/glossary.md.
 */
export type Messages = typeof en;

type Tree = { [key: string]: string | Tree };

/**
 * The messages with the product's name filled in: the files write it as `{brand}`
 * (@tradeloom/brand), so a rename is one change and no screen passes it as a value
 */
export function withBrand<T extends Tree>(tree: T, name: string = BRAND_NAME): T {
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => [
      key,
      typeof value === 'string' ? value.replaceAll(BRAND_PLACEHOLDER, name) : withBrand(value, name),
    ]),
  ) as T;
}

/** The files as written, `{brand}` unfilled (the tests compare these) */
export const MESSAGE_FILES: Record<UiLanguage, Messages> = { en, sv };

export const MESSAGES: Record<UiLanguage, Messages> = { en: withBrand(en), sv: withBrand(sv) };

declare module 'use-intl' {
  interface AppConfig {
    Locale: UiLanguage;
    Messages: Messages;
  }
}
