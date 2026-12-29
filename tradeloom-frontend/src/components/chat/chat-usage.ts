/** "2026-12" → "December 2026" ("december 2026" in sv-SE); formatted in UTC so it never shifts a month */
export function monthLabel(month: string, locale = 'en-GB'): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** The share of the allowance used, whole percent, at most 100 (the bar), and its colour */
export function usageShare(answered: number, allowance: number): { percent: number; color: string } {
  const percent = allowance > 0 ? Math.min(100, Math.floor((answered * 100) / allowance)) : 100;
  const color = percent >= 100 ? 'bg-red-500' : percent >= 80 ? 'bg-amber-500' : 'bg-indigo-500';
  return { percent, color };
}
