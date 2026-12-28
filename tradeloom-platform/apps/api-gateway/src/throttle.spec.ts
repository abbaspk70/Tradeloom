import { SIGNUPS_PER_HOUR, signupsPerHour } from './throttle';

describe('the hourly signup limit', () => {
  const saved = process.env.SIGNUP_LIMIT_PER_HOUR;
  afterEach(() => {
    if (saved === undefined) delete process.env.SIGNUP_LIMIT_PER_HOUR;
    else process.env.SIGNUP_LIMIT_PER_HOUR = saved;
  });

  it('is 5 unless a test stack raises it with a whole number', () => {
    for (const value of [undefined, '', '0', '-3', '2.5', 'many']) {
      if (value === undefined) delete process.env.SIGNUP_LIMIT_PER_HOUR;
      else process.env.SIGNUP_LIMIT_PER_HOUR = value;
      expect(signupsPerHour()).toBe(SIGNUPS_PER_HOUR);
    }
    process.env.SIGNUP_LIMIT_PER_HOUR = '1000';
    expect(signupsPerHour()).toBe(1000);
  });
});
