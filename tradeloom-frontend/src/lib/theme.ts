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
  // The dashboard home (step 4b)
  '/dashboard',
  // Leads (step 4c)
  '/chat/leads',
  // Conversations and Unanswered questions (step 4d)
  '/chat/conversations',
  '/chat/unanswered',
];

export const THEME_STORAGE_KEY = 'theme';
export const THEME_CHOICES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

/** Whether the screen at this address follows the theme choice, else it is shown light */
export function followsThemeChoice(pathname: string | null): boolean {
  if (!pathname) return false;
  return THEMED_SCREENS.some((screen) => pathname === screen || pathname.startsWith(`${screen}/`));
}
