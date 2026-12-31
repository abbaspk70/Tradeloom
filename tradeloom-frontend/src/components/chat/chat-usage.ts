/** "2026-12" → "December 2026" ("december 2026" in sv-SE); formatted in UTC so it never shifts a month */
export function monthLabel(month: string, locale = 'en-GB'): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** How full the month is: a warning from 80 %, full at 100 % (the admins' emails are sent at the same points) */
export type UsageLevel = 'normal' | 'warning' | 'full';
export const usageLevel = (percent: number): UsageLevel => (percent >= 100 ? 'full' : percent >= 80 ? 'warning' : 'normal');

/** The share of the allowance used, whole percent, at most 100 (the bar), and its colour (the owner area's, until it moves) */
export function usageShare(answered: number, allowance: number): { percent: number; color: string } {
  const percent = allowance > 0 ? Math.min(100, Math.floor((answered * 100) / allowance)) : 100;
  const color = { full: 'bg-red-500', warning: 'bg-amber-500', normal: 'bg-indigo-500' }[usageLevel(percent)];
  return { percent, color };
}
