import {
  isDemoPage,
  orderDemoSitemaps,
  pickDemoPages,
  storePlatform,
} from './demo-pages';

describe('demo pages', () => {
  it('leaves out product pages and pages with nothing to learn', () => {
    for (const url of [
      'https://www.phonecare.se/products/sony-xperia-z1-baksida-vit-1',
      'https://gigamex.se/produkt/begagnad/mobil/apple-iphone-12/',
      'https://shop.example/product/case/',
      'https://gigamex.se/cart/',
      'https://gigamex.se/kassa/',
      'https://gigamex.se/mitt-konto/',
      'https://gigamex.se/sitemap/',
      'https://www.phonecare.se/agents.md',
    ]) {
      expect([url, isDemoPage(url)]).toEqual([url, false]);
    }
    for (const url of [
      'https://gigamex.se/',
      'https://gigamex.se/laga-trasig-skarm/',
      'https://www.phonecare.se/pages/reparationer',
      'https://www.phonecare.se/collections/iphone-reparation',
    ]) {
      expect([url, isDemoPage(url)]).toEqual([url, true]);
    }
  });

  it('reads a store’s own pages before its products', () => {
    expect(
      orderDemoSitemaps([
        'https://s.se/sitemap_products_1.xml?from=1&to=2',
        'https://s.se/sitemap_pages_1.xml',
        'https://s.se/sitemap_blogs_1.xml',
        'https://s.se/sitemap_collections_1.xml',
        'https://s.se/sitemap_agentic_discovery.xml',
      ]).map((url) => new URL(url).pathname),
    ).toEqual([
      '/sitemap_pages_1.xml',
      '/sitemap_collections_1.xml',
      '/sitemap_blogs_1.xml',
      '/sitemap_products_1.xml',
      '/sitemap_agentic_discovery.xml',
    ]);
    expect(
      orderDemoSitemaps([
        'https://w.se/product-sitemap.xml',
        'https://w.se/post-sitemap.xml',
        'https://w.se/product_cat-sitemap.xml',
        'https://w.se/page-sitemap.xml',
      ]).map((url) => new URL(url).pathname),
    ).toEqual([
      '/page-sitemap.xml',
      '/product_cat-sitemap.xml',
      '/post-sitemap.xml',
      '/product-sitemap.xml',
    ]);
  });

  it('picks the home page first, sections before details, once each', () => {
    expect(
      pickDemoPages([
        'https://g.se/laga/iphone/8/',
        'https://g.se/products/x',
        'https://g.se/kontakt/',
        'https://g.se/',
        'https://g.se/kontakt/',
      ]),
    ).toEqual([
      'https://g.se/',
      'https://g.se/kontakt/',
      'https://g.se/laga/iphone/8/',
    ]);
  });

  it('finds the store from the sitemap', () => {
    expect(
      storePlatform([], ['https://s.se/sitemap_products_1.xml?from=1']),
    ).toBe('shopify');
    expect(storePlatform(['https://s.se/products/a'], [])).toBe('shopify');
    expect(storePlatform([], ['https://w.se/product-sitemap.xml'])).toBe(
      'woocommerce',
    );
    expect(storePlatform(['https://g.se/produkt/laga/a/'], [])).toBe(
      'woocommerce',
    );
    expect(storePlatform(['https://g.se/kontakt/'], [])).toBeNull();
  });
});
