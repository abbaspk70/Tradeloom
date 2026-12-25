import {
  businessFact,
  locationFact,
  serviceFact,
  shopContext,
  simpleServiceFact,
  tradeInFact,
} from './facts';
import type { ServiceFactSource } from './facts';

const profile = {
  name: 'Shop A',
  website: 'https://shop-a.example',
  email: 'hello@shop-a.example',
  phone: '08-123 456',
  bookingUrl: 'https://shop-a.example/book?service={service_slug}',
  locale: 'sv-SE',
  currency: 'SEK',
};
const shop = shopContext('t1', profile, null);
const at = new Date('2026-12-24T12:00:00Z');

const service = (
  overrides: Partial<ServiceFactSource> = {},
): ServiceFactSource => ({
  id: 's1',
  name: 'iPhone 15 Skärmbyte Original',
  slug: 'iphone-15-skarmbyte-original',
  price: 1290,
  priceIsFrom: false,
  isActive: true,
  availability: 'in_stock',
  leadTimeDays: null,
  durationMinutes: null,
  durationMaxMinutes: null,
  campaignPrice: null,
  campaignStartsAt: null,
  campaignEndsAt: null,
  entityId: 'e1',
  entity: { name: 'iPhone 15', slug: 'iphone-15' },
  entityVariant: null,
  serviceOption: {
    label: 'Original',
    warrantyMonths: 12,
    durationMinutes: null,
    durationMaxMinutes: null,
  },
  serviceTemplate: {
    name: 'Skärmbyte',
    isActive: true,
    warrantyMonths: 6,
    durationMinutes: 30,
    durationMaxMinutes: 60,
  },
  ...overrides,
});

// Intl separates thousands with a narrow no-break space in Swedish
const plain = (text: string) => text.replace(/[^\S\n]/g, ' ');

describe('serviceFact', () => {
  it('writes the service with its price, time, warranty and booking link', () => {
    const fact = serviceFact(service(), shop, at)!;
    expect(fact).toMatchObject({
      sourceType: 'service',
      sourceId: 's1',
      groupId: 'e1',
      title: 'iPhone 15 Skärmbyte Original',
    });
    expect(plain(fact.body)).toBe(
      [
        'For: iPhone 15',
        'Service type: Skärmbyte',
        'Option: Original',
        'Price: 1 290 kr',
        'Time: 30–60 min',
        'Warranty: 12 månaders garanti',
        'Availability: I lager',
        'Booking: https://shop-a.example/book?service=iphone-15-skarmbyte-original',
      ].join('\n'),
    );
  });

  it('links the page the shop shows the service on, its placeholders filled', () => {
    const linked = shopContext(
      't1',
      profile,
      'https://shop-a.example/pages/repairs/laga-{entity_slug}?s={service_slug}',
    );
    expect(serviceFact(service(), linked, at)!.body).toContain(
      'Page: https://shop-a.example/pages/repairs/laga-iphone-15?s=iphone-15-skarmbyte-original',
    );
    expect(serviceFact(service(), shop, at)!.body).not.toContain('Page');
  });

  it('says "from" for a starting price and leaves out a missing price', () => {
    expect(
      plain(serviceFact(service({ priceIsFrom: true }), shop, at)!.body),
    ).toContain('Price: from 1 290 kr');
    expect(serviceFact(service({ price: null }), shop, at)!.body).not.toContain(
      'Price',
    );
  });

  it('writes a campaign with its dates, and drops one that has ended', () => {
    const coming = serviceFact(
      service({
        campaignPrice: 990,
        campaignStartsAt: new Date('2027-01-01T00:00:00Z'),
        campaignEndsAt: new Date('2027-01-31T00:00:00Z'),
      }),
      shop,
      at,
    )!;
    expect(plain(coming.body)).toContain(
      'Campaign price: 990 kr from 2027-01-01 until 2027-01-31',
    );
    const open = serviceFact(service({ campaignPrice: 990 }), shop, at)!;
    expect(plain(open.body)).toContain(
      'Campaign price: 990 kr until further notice',
    );
    const ended = serviceFact(
      service({
        campaignPrice: 990,
        campaignEndsAt: new Date('2026-12-01T00:00:00Z'),
      }),
      shop,
      at,
    )!;
    expect(ended.body).not.toContain('Campaign');
  });

  it('is null for a service the store does not offer', () => {
    expect(serviceFact(service({ isActive: false }), shop, at)).toBeNull();
    expect(
      serviceFact(
        service({
          serviceTemplate: { ...service().serviceTemplate, isActive: false },
        }),
        shop,
        at,
      ),
    ).toBeNull();
  });

  it('uses the shop’s currency and language', () => {
    const english = shopContext(
      't1',
      {
        ...profile,
        locale: 'en-GB',
        currency: 'EUR',
        bookingUrl: null,
      },
      null,
    );
    const body = serviceFact(service({ price: 99.5 }), english, at)!.body;
    expect(body).toContain('Price: €99.50');
    expect(body).toMatch(/Warranty: 12 months/);
    expect(body).not.toContain('Booking');
  });
});

describe('locationFact', () => {
  const location = {
    id: 'l1',
    name: 'Shop A Vasastan',
    street: 'Odengatan 1',
    district: 'Vasastan',
    postalCode: '113 22',
    city: 'Stockholm',
    phone: null,
    email: null,
    openingHours: {
      monday: [{ opens: '10:00', closes: '18:00' }],
      tuesday: [{ opens: '10:00', closes: '18:00' }],
    },
    isActive: true,
  };

  it('writes the address, the shop’s contacts when its own are empty, and the hours', () => {
    const fact = locationFact(location, shop)!;
    expect(fact).toMatchObject({ sourceType: 'location', sourceId: 'l1' });
    expect(fact.body).toContain('Address: Odengatan 1, 113 22 Stockholm');
    expect(fact.body).toContain('Phone: 08-123 456');
    expect(fact.body).toContain(
      'Opening hours:\nMåndag – Tisdag: 10:00 – 18:00',
    );
  });

  it('is null for an inactive location; says when no hours are given', () => {
    expect(locationFact({ ...location, isActive: false }, shop)).toBeNull();
    expect(
      locationFact({ ...location, openingHours: 'x' }, shop)!.body,
    ).toContain('Opening hours: not given');
  });
});

describe('businessFact', () => {
  it('writes the shop’s contacts, without a booking link made for services', () => {
    const fact = businessFact(shop)!;
    expect(fact).toMatchObject({ sourceType: 'business', sourceId: 't1' });
    expect(fact.body).toContain('Website: https://shop-a.example');
    expect(fact.body).not.toContain('Booking');
    expect(
      businessFact({ ...shop, bookingUrl: 'https://shop-a.example/book' })!
        .body,
    ).toContain('Booking: https://shop-a.example/book');
  });

  it('is null without a business profile', () => {
    expect(businessFact(shopContext('t1', null, null))).toBeNull();
  });
});

describe('tradeInFact', () => {
  it('lists the base prices per value in their order, as the most the shop pays', () => {
    const fact = tradeInFact(
      {
        id: 'e1',
        name: 'iPhone 15',
        tradeInBasePrices: [
          { price: 5000, attributeValue: { label: '256 GB', position: 1 } },
          { price: 4500, attributeValue: { label: '128 GB', position: 0 } },
        ],
      },
      shop,
    )!;
    expect(fact).toMatchObject({
      sourceType: 'trade_in',
      sourceId: 'e1',
      groupId: 'e1',
      title: 'Trade-in: iPhone 15',
    });
    expect(plain(fact.body).split('\n').slice(0, 2)).toEqual([
      '128 GB: up to 4 500 kr',
      '256 GB: up to 5 000 kr',
    ]);
  });

  it('writes one base price, and is null without prices', () => {
    expect(
      plain(
        tradeInFact(
          {
            id: 'e1',
            name: 'iPhone 15',
            tradeInBasePrices: [{ price: 3000, attributeValue: null }],
          },
          shop,
        )!.body,
      ),
    ).toContain('Base price: up to 3 000 kr');
    expect(
      tradeInFact({ id: 'e1', name: 'x', tradeInBasePrices: [] }, shop),
    ).toBeNull();
  });
});

describe('simpleServiceFact', () => {
  const row = {
    id: 'cs1',
    name: 'Däckbyte',
    price: 499,
    priceIsFrom: true,
    duration: '30–45 min',
    description: 'Byte av\n fyra däck.',
    link: 'https://shop-a.example/dackbyte',
  };

  it('writes a chat-only shop’s service like a service: price, time, about, page', () => {
    const plain = shopContext(
      't1',
      { ...profile, bookingUrl: 'https://shop-a.example/boka' },
      null,
    );
    const fact = simpleServiceFact(row, plain);
    expect(fact).toMatchObject({
      sourceType: 'chat_service',
      sourceId: 'cs1',
      groupId: null,
      title: 'Däckbyte',
    });
    expect(fact.body).toContain('Price: from 499');
    expect(fact.body).toContain('Time: 30–45 min');
    expect(fact.body).toContain('About: Byte av fyra däck.');
    expect(fact.body).toContain('Page: https://shop-a.example/dackbyte');
    expect(fact.body).toContain('Booking: https://shop-a.example/boka');
  });

  it('says when the price comes later, and leaves out a booking link made for catalog services', () => {
    const fact = simpleServiceFact(
      { ...row, price: null, duration: null, description: null, link: null },
      shop,
    );
    expect(fact.body).toBe('Price: given after the shop has looked at the job');
  });
});
