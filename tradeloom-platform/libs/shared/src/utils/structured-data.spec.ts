import {
  deviceRepairsJsonLd,
  priceRange,
  repairJsonLd,
  repairPriceSummary,
} from './structured-data';

const repair = {
  name: 'iPhone 15 Skärmbyte Original',
  price: 1299,
  currency: 'SEK',
  availability: 'order' as const,
  warrantyMonths: 12,
  seoDescription: 'Originalskärm till iPhone 15',
  faq: [{ question: 'Hur lång tid?', answer: '<p>45 min</p>' }],
  serviceTemplate: { name: 'Skärmbyte' },
};

describe('repairJsonLd', () => {
  it('describes the repair, its offer with warranty, and its FAQ', () => {
    expect(repairJsonLd(repair)).toEqual({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Service',
          name: 'iPhone 15 Skärmbyte Original',
          serviceType: 'Skärmbyte',
          description: 'Originalskärm till iPhone 15',
          offers: {
            '@type': 'Offer',
            price: 1299,
            priceCurrency: 'SEK',
            availability: 'https://schema.org/BackOrder',
            warranty: {
              '@type': 'WarrantyPromise',
              durationOfWarranty: {
                '@type': 'QuantitativeValue',
                value: 12,
                unitCode: 'MON',
              },
            },
          },
        },
        {
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'Hur lång tid?',
              acceptedAnswer: { '@type': 'Answer', text: '<p>45 min</p>' },
            },
          ],
        },
      ],
    });
  });

  it('leaves out what is not set: no price, no warranty, no FAQ', () => {
    expect(
      repairJsonLd({
        ...repair,
        price: null,
        warrantyMonths: null,
        seoDescription: null,
        faq: [],
      }),
    ).toEqual({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Service',
          name: 'iPhone 15 Skärmbyte Original',
          serviceType: 'Skärmbyte',
        },
      ],
    });
  });
});

const repairs = [
  { name: 'Skärmbyte', price: 1299, currency: 'SEK', isActive: true },
  { name: 'Batteribyte', price: 499, currency: 'SEK', isActive: true },
  { name: 'Pris på förfrågan', price: null, currency: 'SEK', isActive: true },
  { name: 'Gammal', price: 99, currency: 'SEK', isActive: false },
];

describe('repairJsonLd during a campaign', () => {
  it('says until when the campaign price holds', () => {
    const graph = repairJsonLd({
      ...repair,
      price: 999,
      campaignEndsAt: '2026-12-15T00:00:00.000Z',
    })['@graph'] as { offers: { price: number; priceValidUntil: string } }[];
    expect(graph[0].offers.price).toBe(999);
    expect(graph[0].offers.priceValidUntil).toBe('2026-12-15');
  });
});

describe('repairJsonLd with a starting price', () => {
  it('gives the lowest price in a PriceSpecification, not an exact price', () => {
    const graph = repairJsonLd({ ...repair, priceIsFrom: true })['@graph'] as {
      offers: Record<string, unknown>;
    }[];
    expect(graph[0].offers.price).toBeUndefined();
    expect(graph[0].offers.priceCurrency).toBe('SEK');
    expect(graph[0].offers.priceSpecification).toEqual({
      '@type': 'PriceSpecification',
      minPrice: 1299,
      priceCurrency: 'SEK',
    });
  });
});

describe('priceRange', () => {
  it('takes the lowest and highest price set, a price of 0 included', () => {
    expect(priceRange([1290, null, 799, undefined, 3690])).toEqual({
      priceFrom: 799,
      priceTo: 3690,
    });
    expect(priceRange([0, 99])).toEqual({ priceFrom: 0, priceTo: 99 });
    expect(priceRange([null, undefined])).toEqual({
      priceFrom: null,
      priceTo: null,
    });
  });
});

describe('repairPriceSummary', () => {
  it('takes the lowest price and counts the active repairs', () => {
    expect(repairPriceSummary(repairs)).toEqual({
      priceFrom: 499,
      repairCount: 3,
    });
    expect(repairPriceSummary([])).toEqual({ priceFrom: null, repairCount: 0 });
  });
});

describe('deviceRepairsJsonLd', () => {
  it('offers the active priced repairs with their range', () => {
    const jsonLd = deviceRepairsJsonLd('Laga iPhone 15', repairs);
    expect(jsonLd?.offers).toEqual({
      '@type': 'AggregateOffer',
      lowPrice: 499,
      highPrice: 1299,
      priceCurrency: 'SEK',
      offerCount: 2,
    });
    expect(
      (
        jsonLd?.hasOfferCatalog as { itemListElement: { price: number }[] }
      ).itemListElement.map((offer) => offer.price),
    ).toEqual([1299, 499]);
  });

  it('offers a starting price as a minimum, the range unchanged', () => {
    const jsonLd = deviceRepairsJsonLd('Laga MacBook', [
      {
        name: 'Skärmbyte',
        price: 1990,
        currency: 'SEK',
        isActive: true,
        priceIsFrom: true,
      },
    ]);
    expect(jsonLd?.offers).toMatchObject({ lowPrice: 1990, highPrice: 1990 });
    expect(
      (jsonLd?.hasOfferCatalog as { itemListElement: unknown[] })
        .itemListElement[0],
    ).toMatchObject({
      priceSpecification: { '@type': 'PriceSpecification', minPrice: 1990 },
    });
  });

  it('is null for a page without a priced repair', () => {
    expect(deviceRepairsJsonLd('Laga iPhone 16e', [])).toBeNull();
  });

  it('names the locations the repairs are offered at, when there are any', () => {
    const place = { '@type': 'Place', name: 'Odengatan' };
    const offers = (locations?: Record<string, unknown>[]) =>
      deviceRepairsJsonLd('Laga iPhone 15', repairs, null, locations)
        ?.offers as Record<string, unknown>;
    expect(offers([place]).availableAtOrFrom).toEqual([place]);
    expect(offers([])).not.toHaveProperty('availableAtOrFrom');
    expect(offers()).not.toHaveProperty('availableAtOrFrom');
  });
});
