// Dark mode (docs/design/dashboard-redesign.md → Decisions 4): only screens built on the
// theme follow the person's choice (light, dark, as the device); the others stay light
// until they move. A moved screen's address goes into THEMED_SCREENS.
export const THEMED_SCREENS: readonly string[] = [
  '/dev/ui',
  // The pages before sign-in (step 4a)
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/accept-invite',
  '/connect-claude',
  // A demo's page from an emailed link (go-to-market.md → M3b)
  '/prova',
  // The dashboard home (step 4b)
  '/dashboard',
  // The Chat screens and the pages under it: Leads (step 4c), Conversations and Unanswered
  // questions (step 4d), the Chatbot screen (step 4e)
  '/chat',
  // Settings, every tab (step 4f)
  '/settings',
  '/owner/demos',
];

export const THEME_STORAGE_KEY = 'theme';
export const THEME_CHOICES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

/** Whether the screen at this address follows the theme choice, else it is shown light */
export function followsThemeChoice(pathname: string | null): boolean {
  if (!pathname) return false;
  return THEMED_SCREENS.some((screen) => pathname === screen || pathname.startsWith(`${screen}/`));
}
