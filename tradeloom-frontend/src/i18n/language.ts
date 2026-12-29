import { UI_LANGUAGES, type UiLanguage } from '@tradeloom/contracts';

/**
 * The dashboard's language (docs/design/languages.md): the person's choice is kept in a
 * cookie, so the server renders the page in it; without one the browser's languages
 * decide, and Swedish (the first market) when neither names one we have.
 */
export const UI_LANGUAGE_COOKIE = 'tl_lang';
export const DEFAULT_UI_LANGUAGE: UiLanguage = UI_LANGUAGES[0];

export const isUiLanguage = (value: unknown): value is UiLanguage =>
  typeof value === 'string' && (UI_LANGUAGES as readonly string[]).includes(value);

/** The first of the browser's languages (Accept-Language, best first) that we have */
export function browserLanguage(acceptLanguage: string | null | undefined): UiLanguage | null {
  const ranked = (acceptLanguage ?? '')
    .split(',')
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      return { language: tag.trim().toLowerCase().split('-')[0], q: q ? Number(q.slice(2)) : 1, index };
    })
    .filter((entry) => entry.language && entry.q > 0 && !Number.isNaN(entry.q))
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return ranked.map((entry) => entry.language).find(isUiLanguage) ?? null;
}

/** The language to render: the cookie's, else the browser's, else the default */
export function pickUiLanguage(cookie: string | null | undefined, acceptLanguage: string | null | undefined): UiLanguage {
  return isUiLanguage(cookie) ? cookie : (browserLanguage(acceptLanguage) ?? DEFAULT_UI_LANGUAGE);
}

/** Every language in its own name, for the pickers */
export const UI_LANGUAGE_NAMES: Record<UiLanguage, string> = { sv: 'Svenska', en: 'English' };

/** The language as a locale for numbers and dates: Swedish as in Sweden ("1 995 kr") */
export const UI_LOCALE_TAGS: Record<UiLanguage, string> = { sv: 'sv-SE', en: 'en-GB' };
