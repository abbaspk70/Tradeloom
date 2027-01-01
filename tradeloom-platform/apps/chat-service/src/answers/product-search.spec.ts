import {
  ProductSearch,
  fromMinorUnits,
  modelWords,
  parseProducts,
  plainText,
  productSearchUrl,
  productsText,
  shopPrice,
  storeSearchPageUrl,
} from './product-search';
import type { Product, ProductStore } from './product-search';

const shopify: ProductStore = {
  platform: 'shopify',
  origin: 'https://shop.example',
  locale: 'sv-SE',
  currency: 'SEK',
};
const woo: ProductStore = {
  platform: 'woocommerce',
  origin: 'https://woo.example',
  locale: 'en-GB',
  currency: 'SEK',
};

describe('productSearchUrl', () => {
  it('asks each platform’s public product search, the words encoded', () => {
    expect(productSearchUrl(shopify, 'laddare & kabel')).toBe(
      'https://shop.example/search/suggest.json?q=laddare%20%26%20kabel&resources%5Btype%5D=product&resources%5Blimit%5D=5&resources%5Boptions%5D%5Bunavailable_products%5D=last',
    );
    expect(productSearchUrl(woo, 'skal')).toBe(
      'https://woo.example/wp-json/wc/store/v1/products?search=skal&per_page=5',
    );
  });

  it('links the store’s own results page for the same words', () => {
    expect(storeSearchPageUrl(shopify, 'skal iphone')).toBe(
      'https://shop.example/search?q=skal%20iphone&type=product',
    );
    expect(storeSearchPageUrl(woo, 'skal')).toBe(
      'https://woo.example/?s=skal&post_type=product',
    );
  });
});

describe('parseProducts', () => {
  it('reads Shopify’s answer: title, price, stock, the store’s own address', () => {
    const body = JSON.stringify({
      resources: {
        results: {
          products: [
            {
              title: 'Samsung Laddare USB-C 15W',
              price: '359.00',
              available: true,
              url: '/products/samsung-laddare?_pos=1&_psq=laddare',
              body: '<p>Snabbladdare <style>.x{color:red}</style>för <b>Samsung</b></p>',
            },
            {
              title: 'Kabel &amp; adapter',
              price: '129.00',
              available: false,
              url: 'https://elsewhere.example/products/x',
            },
          ],
        },
      },
    });
    expect(parseProducts(shopify, body)).toEqual([
      {
        title: 'Samsung Laddare USB-C 15W',
        price: '359\u00a0kr',
        inStock: true,
        url: 'https://shop.example/products/samsung-laddare',
        description: 'Snabbladdare för Samsung',
      },
      {
        title: 'Kabel & adapter',
        price: '129\u00a0kr',
        inStock: false,
        url: null,
        description: null,
      },
    ]);
  });

  it('reads WooCommerce’s answer: prices in minor units with the currency', () => {
    const body = JSON.stringify([
      {
        name: 'iPhone 15 skal &#8211; svart',
        prices: {
          price: '19900',
          currency_code: 'SEK',
          currency_minor_unit: 2,
        },
        is_in_stock: true,
        permalink: 'https://woo.example/produkt/iphone-15-skal/',
        short_description: '',
        description: '<p>Laga iPhone 15: Skärmbyte 1 099 kr</p>',
      },
    ]);
    expect(parseProducts(woo, body)).toEqual([
      {
        title: 'iPhone 15 skal – svart',
        price: 'SEK\u00a0199',
        inStock: true,
        url: 'https://woo.example/produkt/iphone-15-skal/',
        description: 'Laga iPhone 15: Skärmbyte 1 099 kr',
      },
    ]);
  });

  it('keeps the start of a long description, where a repair product’s price list is', () => {
    const body = JSON.stringify([
      {
        name: 'Laga iPhone 13',
        short_description: `<div>Priser för iPhone 13 Batteribyte 499 kr ${'x'.repeat(3000)}</div>`,
      },
    ]);
    const [product] = parseProducts(woo, body);
    expect(product.description).toMatch(
      /^Priser för iPhone 13 Batteribyte 499 kr x/,
    );
    expect(product.description).toHaveLength(1500);
  });

  it('refuses an answer of another shape and keeps at most 5 products', () => {
    expect(() => parseProducts(shopify, '[]')).toThrow();
    expect(() => parseProducts(woo, '{"resources":{}}')).toThrow();
    const many = JSON.stringify(
      Array.from({ length: 9 }, (_, i) => ({ name: `P${i}` })),
    );
    expect(parseProducts(woo, many)).toHaveLength(5);
  });
});

describe('helpers', () => {
  it('writes a store’s price as the shop writes its prices', () => {
    expect(shopPrice('1299.00', shopify)).toBe('1\u00a0299\u00a0kr');
    expect(shopPrice('249.50', shopify)).toBe('249,50\u00a0kr');
    expect(shopPrice('från 99', shopify)).toBe('från 99');
  });

  it('counts minor units on the digits', () => {
    expect(fromMinorUnits('35900', 2)).toBe('359.00');
    expect(fromMinorUnits('5', 2)).toBe('0.05');
    expect(fromMinorUnits('1200', 0)).toBe('1200');
  });

  it('turns a store’s text into plain words', () => {
    expect(
      plainText('<b>Skal</b>&nbsp;för &quot;iPhone&quot; &#x2013; ny'),
    ).toBe('Skal för "iPhone" – ny');
    expect(plainText(42)).toBe('');
  });

  it('writes the products for the bot, or what to do when none were found', () => {
    expect(
      productsText(
        [
          {
            title: 'Laddare',
            price: '359 kr',
            inStock: null,
            url: null,
            description: null,
          },
          {
            title: 'Laga iPhone 13',
            price: '899 kr',
            inStock: true,
            url: 'https://shop.example/product/iphone-13/',
            description: 'Batteribyte 499 kr',
          },
        ],
        'laddare',
        'https://shop.example/search?q=laddare&type=product',
      ),
    ).toMatch(
      /- Laddare \| 359 kr \| stock not shown \| no page\n- Laga iPhone 13 \| 899 kr \| in stock \| https:\/\/shop\.example\/product\/iphone-13\/\n {2}Description: Batteribyte 499 kr\nAll the store's results for these words: https:\/\/shop\.example\/search\?q=laddare&type=product$/,
    );
    expect(productsText([], 'laddare', 'https://x')).toContain(
      'found no products',
    );
    // Products found by the model alone say so
    expect(
      productsText(
        [
          {
            title: 'Laga iPhone 13',
            price: null,
            inStock: null,
            url: null,
            description: null,
          },
        ],
        'iPhone 13',
        'https://x',
        'skärmbyte iPhone 13',
      ),
    ).toMatch(/^The store's search found nothing for "skärmbyte iPhone 13"/);
  });

  it('finds a search’s model words', () => {
    expect(modelWords('Galaxy S22 skärmbyte')).toBe('Galaxy S22');
    expect(modelWords('skärmbyte iPhone 13')).toBe('iPhone 13');
    expect(modelWords('laga PS5 handkontroll')).toBe('laga PS5');
    expect(modelWords('iPhone 13')).toBeNull();
    expect(modelWords('laddare')).toBeNull();
  });
});

describe('ProductSearch', () => {
  class StubSearch extends ProductSearch {
    calls: string[] = [];
    protected find(_store: ProductStore, words: string): Promise<Product[]> {
      this.calls.push(words);
      return Promise.resolve(
        words === 'iPhone 13'
          ? [
              {
                title: 'Laga iPhone 13',
                price: '899 kr',
                inStock: true,
                url: null,
                description: 'Byt Skärm 999 kr',
              },
            ]
          : [],
      );
    }
  }

  it('searches the model alone once when every word finds nothing', async () => {
    const search = new StubSearch();
    const text = await search.search('t1', woo, 'skärmbyte iPhone 13');
    expect(search.calls).toEqual(['skärmbyte iPhone 13', 'iPhone 13']);
    expect(text).toContain('found nothing for "skärmbyte iPhone 13"');
    expect(text).toContain('Description: Byt Skärm 999 kr');
  });

  it('says nothing was found when the model alone finds nothing too', async () => {
    const search = new StubSearch();
    const text = await search.search('t1', woo, 'laddare Galaxy S22');
    expect(search.calls).toEqual(['laddare Galaxy S22', 'Galaxy S22']);
    expect(text).toContain('found no products for "laddare Galaxy S22"');
  });
});
