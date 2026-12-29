'use client';

import { useLocale } from 'use-intl';
import { UI_LOCALE_TAGS } from './language';

/** The screen's language as a locale for numbers and dates ("sv-SE", "en-GB") */
export const useLocaleTag = () => UI_LOCALE_TAGS[useLocale()];
