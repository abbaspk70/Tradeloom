import type { UiLanguage } from '@tradeloom/contracts';
import en from './messages/en.json';
import sv from './messages/sv.json';

/**
 * The dashboard's texts, one file per language (docs/design/languages.md). English names
 * the keys every language has (messages.test.ts checks the others against it); a key names
 * the meaning, never the English words. Terms follow docs/design/glossary.md.
 */
export type Messages = typeof en;

export const MESSAGES: Record<UiLanguage, Messages> = { en, sv };

declare module 'use-intl' {
  interface AppConfig {
    Locale: UiLanguage;
    Messages: Messages;
  }
}
