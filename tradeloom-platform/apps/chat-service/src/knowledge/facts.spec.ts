import {
  NO_LINKS,
  businessFact,
  locationFact,
  serviceFact,
  serviceTypeFaqFacts,
  shopContext,
  simpleServiceFact,
  tradeInFact,
  tradeInFaqFacts,
} from './facts';
import type { ServiceFactSource } from './facts';
import type { TradeInDevice } from '@app/shared';

const profile = {
  name: 'Shop A',
  website: 'https://shop-a.example',
  email: 'hello@shop-a.example',
  phone: '08-123 456',
  bookingUrl: 'https://shop-a.example/book?service={service_slug}',
  locale: 'sv-SE',
  currency: 'SEK',
};
const shop = shopContext('t1', profile, NO_LINKS);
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
    const linked = shopContext('t1', profile, {
      serviceLink:
        'https://shop-a.example/pages/repairs/laga-{entity_slug}?s={service_slug}',
      tradeInLink: null,
    });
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
    // Midnight on the 24th in Sweden is 23:00 UTC on the 23rd: the shop's dates
    const christmas = serviceFact(
      service({
        campaignPrice: 990,
        campaignStartsAt: new Date('2027-12-23T23:00:00Z'),
        campaignEndsAt: new Date('2027-12-26T22:59:00Z'),
      }),
      shop,
      at,
    )!;
    expect(plain(christmas.body)).toContain('from 2027-12-24 until 2027-12-26');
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
      NO_LINKS,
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
    expect(businessFact(shopContext('t1', null, NO_LINKS))).toBeNull();
  });
});

describe('tradeInFact', () => {
  const entity = { id: 'e1', name: 'iPhone 15', slug: 'iphone-15' };
  const device: TradeInDevice = {
    roundingStep: 10,
    attributes: [{ key: 'color', label: 'Färg', values: [] }],
    storageLabel: 'Lagring',
    prices: [
      { attributeValueId: 'v2', storage: '256 GB', price: 5000 },
      { attributeValueId: 'v1', storage: '128 GB', price: 4500 },
    ],
    questions: [
      {
        key: 'screen',
        label: 'Skärmens skick',
        multiple: false,
        answers: [
          { key: 'ny', label: 'Som ny', percent: 0 },
          { key: 'sprucken', label: 'Sprucken', percent: 35 },
        ],
      },
      {
        key: 'faults',
        label: 'Funktionsfel',
        multiple: true,
        answers: [{ key: 'kamera', label: 'Kamera', percent: 20 }],
      },
    ],
  };

  it('lists the base prices in the store’s order and the questions without percentages', () => {
    const fact = tradeInFact(entity, device, shop)!;
    expect(fact).toMatchObject({
      sourceType: 'trade_in',
      sourceId: 'e1',
      groupId: 'e1',
      title: 'Trade-in: iPhone 15',
    });
    expect(plain(fact.body).split('\n')).toEqual([
      '256 GB: up to 5 000 kr',
      '128 GB: up to 4 500 kr',
      'The base price is for one without faults; the offer is lower for faults and is final only when the shop has checked it.',
      'Questions for an estimate (after the Lagring):',
      '- Skärmens skick: Som ny / Sprucken',
      '- Funktionsfel (one or more): Kamera',
    ]);
    expect(fact.body).not.toContain('%');
  });

  it('keeps the prices and percentages for the estimate tool, colour left out', () => {
    expect(tradeInFact(entity, device, shop)!.data).toEqual({
      locale: 'sv-SE',
      currency: 'SEK',
      roundingStep: 10,
      storageLabel: 'Lagring',
      prices: [
        { storage: '256 GB', price: 5000 },
        { storage: '128 GB', price: 4500 },
      ],
      questions: [
        {
          label: 'Skärmens skick',
          multiple: false,
          answers: [
            { label: 'Som ny', percent: 0 },
            { label: 'Sprucken', percent: 35 },
          ],
        },
        {
          label: 'Funktionsfel',
          multiple: true,
          answers: [{ label: 'Kamera', percent: 20 }],
        },
      ],
    });
  });

  it('gives the device’s trade-in page when the shop set the link', () => {
    const linked = shopContext('t1', profile, {
      serviceLink: null,
      tradeInLink: 'https://shop-a.example/pages/salj/{entity_slug}',
    });
    expect(tradeInFact(entity, device, linked)!.body).toContain(
      'Trade-in page: https://shop-a.example/pages/salj/iphone-15',
    );
    expect(tradeInFact(entity, device, shop)!.body).not.toContain('page');
  });

  it('writes one base price, and is null without prices', () => {
    const one = {
      ...device,
      storageLabel: null,
      prices: [{ attributeValueId: null, storage: null, price: 3000 }],
      questions: [],
    };
    const body = plain(tradeInFact(entity, one, shop)!.body);
    expect(body).toContain('Base price: up to 3 000 kr');
    expect(body).not.toContain('Questions');
    expect(tradeInFact(entity, { ...device, prices: [] }, shop)).toBeNull();
  });
});

describe('tradeInFaqFacts', () => {
  it('keeps the general entries, the device in general words, and leaves out one device’s price', () => {
    const facts = tradeInFaqFacts([
      {
        question: 'Vad får jag för min {entity_name}?',
        answer: 'Upp till {max_price}.',
      },
      { question: 'Hur får jag betalt?', answer: 'Via banköverföring.' },
      {
        question: 'Hur skickar jag min {entity_name}?',
        answer: 'Med fraktsedeln.',
      },
      { question: ' ', answer: 'Tom' },
      'not an entry',
    ]);
    expect(facts.map(({ title, body }) => ({ title, body }))).toEqual([
      { title: 'Trade-in: Hur får jag betalt?', body: 'Via banköverföring.' },
      {
        title: 'Trade-in: Hur skickar jag min the device?',
        body: 'Med fraktsedeln.',
      },
    ]);
    expect(facts[0]).toMatchObject({
      sourceType: 'trade_in_faq',
      groupId: null,
    });
    expect(facts[0].sourceId).toMatch(/^[0-9a-f]{32}$/);
    // The same text keeps its id
    expect(
      tradeInFaqFacts([
        { question: 'Hur får jag betalt?', answer: 'Via banköverföring.' },
      ])[0].sourceId,
    ).toBe(facts[0].sourceId);
  });

  it('gives an entry saved twice once', () => {
    const entry = {
      question: 'Hur får jag betalt?',
      answer: 'Banköverföring.',
    };
    expect(tradeInFaqFacts([entry, { ...entry }])).toHaveLength(1);
  });

  it('gives none for a missing or empty FAQ', () => {
    expect(tradeInFaqFacts(undefined)).toEqual([]);
    expect(tradeInFaqFacts([])).toEqual([]);
  });
});

describe('serviceTypeFaqFacts', () => {
  const type = (id: string, name: string, faq: unknown) => ({ id, name, faq });

  it('makes a fact of a type’s own general entry, the type named and the device in general words', () => {
    const [fact] = serviceTypeFaqFacts([
      type('st1', 'Skärmbyte', [
        {
          question: 'Vad är skillnaden mellan Original och Standard?',
          answer: 'Original är tillverkarens egen del för {entity_name}.',
        },
      ]),
    ]);
    expect(fact.sourceId).toMatch(/^[0-9a-f]{32}$/);
    expect({ ...fact, sourceId: undefined }).toEqual({
      sourceType: 'service_type_faq',
      sourceId: undefined,
      groupId: null,
      title: 'Skärmbyte: Vad är skillnaden mellan Original och Standard?',
      body: 'Original är tillverkarens egen del för the device.\nService types: Skärmbyte',
    });
  });

  it('gives one fact for an entry several types share, naming them, with the same id every time', () => {
    const shared = {
      question: 'Behöver jag boka tid?',
      answer: 'Nej, drop-in.',
    };
    const data = {
      question: 'Försvinner min data vid {template_name}?',
      answer: 'Nej.',
    };
    const types = [
      type('st1', 'Skärmbyte', [shared, data]),
      type('st2', 'Batteribyte', [shared, data]),
    ];
    const facts = serviceTypeFaqFacts(types);
    expect(facts).toEqual([
      expect.objectContaining({
        title: 'Behöver jag boka tid?',
        body: 'Nej, drop-in.\nService types: Skärmbyte, Batteribyte',
      }),
      expect.objectContaining({
        title: 'Försvinner min data vid the repair?',
      }),
    ]);
    expect(serviceTypeFaqFacts(types).map((fact) => fact.sourceId)).toEqual(
      facts.map((fact) => fact.sourceId),
    );
  });

  it('leaves out entries about one repair (price, time, warranty, option, attribute) and broken ones', () => {
    const facts = serviceTypeFaqFacts([
      type('st1', 'Skärmbyte', [
        { question: 'Vad kostar det?', answer: 'Det kostar {price} kr.' },
        { question: 'Hur lång tid?', answer: 'Normalt {duration}.' },
        { question: 'Garanti?', answer: 'Du får {warranty}.' },
        { question: 'Med {variant_name}?', answer: 'Ja.' },
        { question: 'Färg?', answer: '{attribute.color}' },
        { question: '', answer: 'Tom fråga' },
        { question: 'Inget svar' },
        'inte ett objekt',
        { question: 'Behöver jag boka?', answer: 'Nej, drop-in.' },
      ]),
      type('st2', 'Glasbyte', {}),
      type('st3', 'Batteribyte', null),
    ]);
    expect(facts.map((fact) => fact.title)).toEqual([
      'Skärmbyte: Behöver jag boka?',
    ]);
  });
});

describe('simpleServiceFact', () => {
  const row = {
    id: 'cs1',
    name: 'Däckbyte',
    category: null,
    price: 499,
    priceIsFrom: true,
    priceTo: null,
    duration: '30–45 min',
    description: 'Byte av\n fyra däck.',
    link: 'https://shop-a.example/dackbyte',
    bookingLink: null,
  };

  it('writes a chat-only shop’s service like a service: price, time, about, page', () => {
    const plain = shopContext(
      't1',
      { ...profile, bookingUrl: 'https://shop-a.example/boka' },
      NO_LINKS,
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

  it('gives the service’s own booking link before the shop’s', () => {
    const plain = shopContext(
      't1',
      { ...profile, bookingUrl: 'https://shop-a.example/boka' },
      NO_LINKS,
    );
    const fact = simpleServiceFact(
      { ...row, bookingLink: 'https://boka.example/dackbyte' },
      plain,
    );
    expect(fact.body).toContain('Booking: https://boka.example/dackbyte');
    expect(fact.body).not.toContain('shop-a.example/boka');
  });

  it('names the category and gives a range as one', () => {
    const fact = simpleServiceFact(
      {
        ...row,
        category: 'Däck',
        priceIsFrom: false,
        price: 500,
        priceTo: 900,
      },
      shop,
    );
    expect(fact.body).toContain('Category: Däck');
    expect(fact.body).toMatch(/Price: 500\s*kr to 900\s*kr/);
    expect(fact.body).not.toContain('from');
  });

  it('says when the price comes later, and leaves out a booking link made for catalog services', () => {
    const fact = simpleServiceFact(
      { ...row, price: null, duration: null, description: null, link: null },
      shop,
    );
    expect(fact.body).toBe('Price: given after the shop has looked at the job');
  });
});
