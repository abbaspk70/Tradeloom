// The shop's calendar (root CLAUDE.md → Standard Practice → Time): times are stored in UTC,
// days, weeks and months are cut on the shop's clock. Every shop is in Sweden until shops
// have their own time zone; then this constant becomes a column.
export const SHOP_TIME_ZONE = 'Europe/Stockholm';

const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: SHOP_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  weekday: 'short',
});
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function shopClock(at: Date) {
  const part = Object.fromEntries(
    clock.formatToParts(at).map(({ type, value }) => [type, value]),
  );
  return {
    year: Number(part.year),
    month: Number(part.month),
    day: Number(part.day),
    hour: Number(part.hour),
    minute: Number(part.minute),
    second: Number(part.second),
    weekday: WEEKDAYS.indexOf(part.weekday),
  };
}

const pad = (value: number) => String(value).padStart(2, '0');

/** "2026-12-28": the shop's date at `at` */
export function shopDate(at: Date = new Date()): string {
  const { year, month, day } = shopClock(at);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** "2026-12": the shop's month at `at` */
export const shopMonth = (at: Date = new Date()): string =>
  shopDate(at).slice(0, 7);

/** The shop's day of the week at `at`: Monday 0 … Sunday 6 */
export const shopWeekday = (at: Date = new Date()): number =>
  shopClock(at).weekday;

/** A date ("2026-12-28") `days` later (negative: earlier); calendar days, no clock */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

/** A month ("2026-12") `months` later (negative: earlier) */
export function addMonths(month: string, months: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + months, 1))
    .toISOString()
    .slice(0, 7);
}

// How far the shop's clock is ahead of UTC at `at`, in ms (1 or 2 hours in Sweden)
function offsetMs(at: Date): number {
  const c = shopClock(at);
  const asUtc = Date.UTC(
    c.year,
    c.month - 1,
    c.day,
    c.hour,
    c.minute,
    c.second,
  );
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * The moment the shop's day ("2026-12-28") starts: its midnight, as a UTC instant.
 * Swedish clocks change at 02:00 or 03:00, so midnight always exists once.
 */
export function shopMidnight(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const guess = Date.UTC(year, month - 1, day);
  const first = guess - offsetMs(new Date(guess));
  return new Date(guess - offsetMs(new Date(first)));
}

/** The moment the shop's month ("2026-12") starts */
export const shopMonthStart = (month: string): Date =>
  shopMidnight(`${month}-01`);
