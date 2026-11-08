import { CurrencySchema } from './common.contracts';
import { SaveBusinessProfileSchema } from './business-profile.contracts';
import { BusinessProfileResponseSchema } from './business-profile.responses';

const profile = {
  name: 'PhoneNeed',
  website: 'https://phoneneed.se',
  email: 'info@phoneneed.se',
  phone: '08-123 456 78',
  bookingUrl: 'https://phoneneed.se/boka?reparation={service_slug}',
  locale: 'sv-SE',
  currency: 'SEK',
};

describe('SaveBusinessProfileSchema', () => {
  it('takes a whole profile; contacts and the booking link may be left out or cleared', () => {
    expect(SaveBusinessProfileSchema.parse(profile)).toEqual(profile);
    expect(
      SaveBusinessProfileSchema.parse({
        name: ' PhoneNeed ',
        locale: 'en-GB',
        currency: 'eur',
        email: null,
      }),
    ).toEqual({
      name: 'PhoneNeed',
      locale: 'en-GB',
      currency: 'EUR',
      email: null,
    });
  });

  it('refuses an unknown language, a missing or wrong currency, a website that is not http(s), a bad e-mail and unknown keys', () => {
    for (const change of [
      { locale: 'de-DE' },
      { currency: 'kr' },
      { currency: undefined },
      { website: 'ftp://phoneneed.se' },
      { email: 'not-an-email' },
      { bookingUrl: 'phoneneed.se/boka' },
      { name: '' },
      { logo: 'x' },
    ]) {
      expect(
        SaveBusinessProfileSchema.safeParse({ ...profile, ...change }).success,
      ).toBe(false);
    }
  });
});

describe('BusinessProfileResponseSchema', () => {
  it('is null before a profile is saved, and a saved profile as JSON', () => {
    expect(BusinessProfileResponseSchema.parse(null)).toBeNull();
    const saved = {
      ...profile,
      id: 'p1',
      tenantId: 't1',
      createdAt: '2026-11-04T10:00:00.000Z',
      updatedAt: '2026-11-04T10:00:00.000Z',
    };
    expect(BusinessProfileResponseSchema.parse(saved)).toEqual(saved);
  });
});

describe('CurrencySchema', () => {
  it('takes a three-letter code, upper-cased, and refuses a word', () => {
    expect(CurrencySchema.parse(' sek ')).toBe('SEK');
    expect(CurrencySchema.parse('EUR')).toBe('EUR');
    for (const value of ['kr', 'SEKR', '€', '']) {
      expect(CurrencySchema.safeParse(value).success).toBe(false);
    }
  });
});
