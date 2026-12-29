'use client';

import { IntlProvider } from 'use-intl';
import type { UiLanguage } from '@tradeloom/contracts';
import type { Messages } from './messages';

// Dates and times are shown on the shop's clock (root CLAUDE.md → Time)
const SHOP_TIME_ZONE = 'Europe/Stockholm';

/** The dashboard's texts in the chosen language, for every screen below it */
export function I18nProvider({ locale, messages, children }: { locale: UiLanguage; messages: Messages; children: React.ReactNode }) {
  return (
    <IntlProvider locale={locale} messages={messages} timeZone={SHOP_TIME_ZONE}>
      {children}
    </IntlProvider>
  );
}
