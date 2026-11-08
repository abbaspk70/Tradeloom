import {
  bookingUrlFor,
  organizationJsonLd,
  toBusinessSyncData,
} from './business';

const profile = {
  name: 'PhoneNeed',
  website: 'https://phoneneed.se',
  email: 'info@phoneneed.se',
  phone: '08-123 456 78',
  bookingUrl: 'https://phoneneed.se/boka?r={service_slug}&e={entity_slug}',
  locale: 'en-GB',
};

describe('toBusinessSyncData', () => {
  it('sends the profile, or no business and Swedish without one', () => {
    expect(toBusinessSyncData(profile)).toEqual({
      name: 'PhoneNeed',
      website: 'https://phoneneed.se',
      email: 'info@phoneneed.se',
      phone: '08-123 456 78',
      locale: 'en-GB',
    });
    expect(toBusinessSyncData(null)).toEqual({
      name: null,
      website: null,
      email: null,
      phone: null,
      locale: 'sv-SE',
    });
    expect(toBusinessSyncData({ ...profile, locale: 'xx' }).locale).toBe(
      'sv-SE',
    );
  });
});

describe('bookingUrlFor', () => {
  const names = {
    serviceSlug: 'a',
    serviceName: 'A',
    entitySlug: 'b',
    entityName: 'B',
  };
  it('fills the repair and its device into the profile’s link', () => {
    expect(
      bookingUrlFor(profile.bookingUrl, {
        serviceSlug: 'iphone-15-skarmbyte-original',
        serviceName: 'Skärmbyte',
        entitySlug: 'iphone 15',
        entityName: 'iPhone 15',
      }),
    ).toBe(
      'https://phoneneed.se/boka?r=iphone-15-skarmbyte-original&e=iphone%2015',
    );
    expect(
      bookingUrlFor('https://x.se/boka?r={service_name}&e={entity_name}', {
        serviceSlug: 'a',
        serviceName: 'Skärmbyte & glas',
        entitySlug: 'b',
        entityName: 'iPhone 15',
      }),
    ).toBe('https://x.se/boka?r=Sk%C3%A4rmbyte%20%26%20glas&e=iPhone%2015');
    expect(bookingUrlFor(null, names)).toBeNull();
    expect(bookingUrlFor('https://x.se/boka', names)).toBe('https://x.se/boka');
  });
});

describe('organizationJsonLd', () => {
  it('describes the business, and is null without a profile', () => {
    expect(organizationJsonLd(toBusinessSyncData(profile))).toEqual({
      '@type': 'Organization',
      '@id': 'https://phoneneed.se#organization',
      name: 'PhoneNeed',
      url: 'https://phoneneed.se',
      telephone: '08-123 456 78',
      email: 'info@phoneneed.se',
    });
    expect(
      organizationJsonLd(
        toBusinessSyncData({
          ...profile,
          website: null,
          email: null,
          phone: null,
        }),
      ),
    ).toEqual({ '@type': 'Organization', name: 'PhoneNeed' });
    expect(organizationJsonLd(toBusinessSyncData(null))).toBeNull();
  });
});
