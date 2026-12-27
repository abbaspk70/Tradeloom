import {
  addDays,
  addMonths,
  shopDate,
  shopMidnight,
  shopMonth,
  shopMonthStart,
  shopWeekday,
} from './shop-time';

describe('shop time (Europe/Stockholm)', () => {
  it('cuts the date and month on the shop’s clock, not UTC', () => {
    // 00:30 on 1 January in Stockholm (winter, UTC+1) is still 31 December in UTC
    const newYear = new Date('2026-12-31T23:30:00Z');
    expect(shopDate(newYear)).toBe('2027-01-01');
    expect(shopMonth(newYear)).toBe('2027-01');
    // 00:30 on 1 July (summer, UTC+2)
    const july = new Date('2027-06-30T22:30:00Z');
    expect(shopDate(july)).toBe('2027-07-01');
    expect(shopMonth(july)).toBe('2027-07');
    // 23:30 on 31 December in Stockholm is 22:30 UTC: still December
    expect(shopMonth(new Date('2026-12-31T22:30:00Z'))).toBe('2026-12');
  });

  it('gives the weekday on the shop’s clock, Monday first', () => {
    // Sunday 27 December 23:30 UTC = Monday 28 December 00:30 in Stockholm
    expect(shopWeekday(new Date('2026-12-27T23:30:00Z'))).toBe(0);
    expect(shopWeekday(new Date('2026-12-27T12:00:00Z'))).toBe(6);
  });

  it('adds calendar days and months across month and year ends', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-12', -11)).toBe('2026-01');
    expect(addMonths('2026-11', 2)).toBe('2027-01');
  });

  it('finds the instant a shop day starts, in winter and summer time', () => {
    expect(shopMidnight('2026-12-28').toISOString()).toBe(
      '2026-12-27T23:00:00.000Z',
    );
    expect(shopMidnight('2027-07-01').toISOString()).toBe(
      '2027-06-30T22:00:00.000Z',
    );
    expect(shopMonthStart('2027-01').toISOString()).toBe(
      '2026-12-31T23:00:00.000Z',
    );
  });

  it('handles the days the clocks change', () => {
    // Summer time starts Sunday 28 March 2027 at 02:00; ends Sunday 31 October at 03:00
    expect(shopMidnight('2027-03-28').toISOString()).toBe(
      '2027-03-27T23:00:00.000Z',
    );
    expect(shopMidnight('2027-03-29').toISOString()).toBe(
      '2027-03-28T22:00:00.000Z',
    );
    expect(shopMidnight('2027-10-31').toISOString()).toBe(
      '2027-10-30T22:00:00.000Z',
    );
    expect(shopMidnight('2027-11-01').toISOString()).toBe(
      '2027-10-31T23:00:00.000Z',
    );
  });
});
