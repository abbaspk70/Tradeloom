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
      // phonia.se and datorreparation.se: drafts, thank-you pages, theme parts, checkout steps
      'https://phonia.se/test-2/',
      'https://phonia.se/tack/',
      'https://phonia.se/top-footer/',
      'https://phonia.se/above-footer-2023/',
      'https://datorreparation.se/kassan/',
      'https://datorreparation.se/cookie-policy-eu/',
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
    // teknikpunkten.se: its model pages are a theme's own kind, read before the blog's posts
    expect(
      orderDemoSitemaps([
        'https://w.se/product-sitemap.xml',
        'https://w.se/post-sitemap.xml',
        'https://w.se/device-sitemap.xml',
        'https://w.se/product_cat-sitemap.xml',
        'https://w.se/page-sitemap.xml',
      ]).map((url) => new URL(url).pathname),
    ).toEqual([
      '/page-sitemap.xml',
      '/product_cat-sitemap.xml',
      '/device-sitemap.xml',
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

  it('reads articles and guides after the shop’s other pages, and keeps the sitemaps’ order', () => {
    // lagamobil.se: guides at every depth; teknikpunkten.se: posts at the top level, listed
    // after the model pages because their sitemap is read last
    expect(
      pickDemoPages([
        'https://l.se/guider/iphone/laddar-inte/',
        'https://l.se/guider/',
        'https://l.se/blogg/',
        'https://l.se/reparationer/apple/',
        'https://l.se/kontakt/',
        'https://l.se/laga-iphone-13-stockholm/',
        'https://l.se/iphone-blir-varm/',
        'https://l.se/',
      ]),
    ).toEqual([
      'https://l.se/',
      'https://l.se/kontakt/',
      'https://l.se/laga-iphone-13-stockholm/',
      'https://l.se/iphone-blir-varm/',
      'https://l.se/reparationer/apple/',
      'https://l.se/guider/',
      'https://l.se/blogg/',
      'https://l.se/guider/iphone/laddar-inte/',
    ]);
  });

  it('reads the pages visitors ask about before the rest (phonecare.se)', () => {
    const categories = Array.from(
      { length: 60 },
      (_, n) => `https://www.phonecare.se/pages/reservdelar-${n}`,
    );
    const picked = pickDemoPages([
      ...categories,
      'https://www.phonecare.se/pages/kontakta-oss',
      'https://www.phonecare.se/pages/om-oss',
      'https://www.phonecare.se/pages/vanliga-fragor',
      'https://www.phonecare.se/pages/besok-var-butik',
      'https://www.phonecare.se/pages/skicka-in-laga',
      'https://www.phonecare.se/pages/garantivillkor',
    ]).slice(0, 6);
    expect(picked.map((url) => new URL(url).pathname)).toEqual([
      '/pages/kontakta-oss',
      '/pages/om-oss',
      '/pages/vanliga-fragor',
      '/pages/besok-var-butik',
      '/pages/skicka-in-laga',
      '/pages/garantivillkor',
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
