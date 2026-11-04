import { locationJsonLd, openingHoursLabel, toOpeningHours } from './locations';
import { toBusinessSyncData } from './business';

const weekdays = { opens: '10:00', closes: '18:00' };
const odengatan = {
  monday: [weekdays],
  tuesday: [weekdays],
  wednesday: [weekdays],
  thursday: [weekdays],
  friday: [weekdays],
  saturday: [{ opens: '11:00', closes: '16:00' }],
  sunday: [],
};

describe('openingHoursLabel', () => {
  it('writes one line per run of days with the same hours, as the store does', () => {
    expect(openingHoursLabel(odengatan, 'sv-SE')).toBe(
      'Måndag – Fredag: 10:00 – 18:00\nLördag: 11:00 – 16:00\nSöndag: Stängt',
    );
    expect(openingHoursLabel(odengatan, 'en-GB')).toBe(
      'Monday – Friday: 10:00 – 18:00\nSaturday: 11:00 – 16:00\nSunday: Closed',
    );
  });

  it('keeps days apart when their hours differ, and lists split days', () => {
    expect(
      openingHoursLabel(
        {
          monday: [weekdays],
          wednesday: [
            { opens: '09:00', closes: '12:00' },
            { opens: '13:00', closes: '17:00' },
          ],
        },
        'sv-SE',
      ),
    ).toBe(
      'Måndag: 10:00 – 18:00\nTisdag: Stängt\nOnsdag: 09:00 – 12:00, 13:00 – 17:00\nTorsdag – Söndag: Stängt',
    );
  });

  it('is empty without any hours; unreadable stored hours count as none', () => {
    expect(openingHoursLabel({}, 'sv-SE')).toBe('');
    expect(toOpeningHours({ monday: 'all day' })).toEqual({});
  });
});

describe('locationJsonLd', () => {
  const location = {
    name: 'PhoneNeed Odengatan',
    slug: 'stockholm-odengatan',
    street: 'Odengatan 27',
    postalCode: '113 51',
    city: 'Stockholm',
    country: 'SE',
    latitude: 59.345,
    longitude: 18.05,
    phone: '0736350983',
    email: null,
    openingHours: { saturday: [{ opens: '11:00', closes: '16:00' }] },
  };

  it('describes the location as a LocalBusiness of the business', () => {
    const business = toBusinessSyncData({
      name: 'PhoneNeed',
      website: 'https://phoneneed.se',
      email: null,
      phone: null,
      bookingUrl: null,
      locale: 'sv-SE',
    });
    expect(locationJsonLd(location, business)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: 'PhoneNeed Odengatan',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Odengatan 27',
        postalCode: '113 51',
        addressLocality: 'Stockholm',
        addressCountry: 'SE',
      },
      geo: { '@type': 'GeoCoordinates', latitude: 59.345, longitude: 18.05 },
      telephone: '0736350983',
      openingHoursSpecification: [
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: 'https://schema.org/Saturday',
          opens: '11:00',
          closes: '16:00',
        },
      ],
      parentOrganization: {
        '@type': 'Organization',
        '@id': 'https://phoneneed.se#organization',
        name: 'PhoneNeed',
        url: 'https://phoneneed.se',
      },
    });
  });

  it('leaves out what is not known, and the organization without a profile', () => {
    const json = locationJsonLd(
      { ...location, latitude: null, phone: null, openingHours: {} },
      toBusinessSyncData(null),
    );
    expect(Object.keys(json)).toEqual(['@context', '@type', 'name', 'address']);
  });
});
