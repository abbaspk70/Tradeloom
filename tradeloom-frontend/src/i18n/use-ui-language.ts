'use client';

import type { UiLanguage } from '@tradeloom/contracts';
import { UI_LANGUAGE_COOKIE } from './language';

const YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * Show the dashboard in a language (null: the browser's): the cookie the server renders
 * from, then a reload so every text, also the server's, changes at once
 */
export function switchUiLanguage(language: UiLanguage | null): void {
  document.cookie =
    language === null
      ? `${UI_LANGUAGE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
      : `${UI_LANGUAGE_COOKIE}=${language}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
  window.location.reload();
}

/** The language the cookie holds, if any (a person's own choice) */
export function cookieUiLanguage(): string | null {
  const entry = document.cookie.split('; ').find((part) => part.startsWith(`${UI_LANGUAGE_COOKIE}=`));
  return entry ? entry.slice(UI_LANGUAGE_COOKIE.length + 1) || null : null;
}
