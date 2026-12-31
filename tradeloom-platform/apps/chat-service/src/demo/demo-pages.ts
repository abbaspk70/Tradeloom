import type { ChatProductPlatform } from '@prisma/client';

// Which of a prospect's pages a demo reads (docs/design/go-to-market.md → M3): its at most 50
// pages go to what the shop says about itself (repairs, prices, shops, terms), not to product
// pages, which the live product search answers for a Shopify or WooCommerce store, nor to
// pages without anything to learn (cart, checkout, account).

/** Product pages: Shopify `/products/…`, WooCommerce `/product/…` or `/produkt/…` */
const PRODUCT_PATH = /^\/(products|product|produkt)\/[^/]+/i;
/** Pages with nothing for the bot: the cart, the checkout, the account, search, feeds, files */
const NOTHING_TO_LEARN =
  /^\/(cart|kassa|checkout|varukorg|mitt-konto|my-account|account|konto|search|sok|sitemap|feed|wp-json|wp-admin|wp-login\.php)(\/|$)/i;
const NOT_A_PAGE = /\.(md|txt|xml|json|pdf|jpe?g|png|gif|webp|svg|zip)$/i;

export function isDemoPage(url: string): boolean {
  const { pathname } = new URL(url);
  return (
    !PRODUCT_PATH.test(pathname) &&
    !NOTHING_TO_LEARN.test(pathname) &&
    !NOT_A_PAGE.test(pathname)
  );
}

/**
 * A sitemap index's children, the shop's own pages first, then its other content (a theme's
 * own kinds such as `device-sitemap`, often a page per model with its prices), blog posts and
 * its products last (Shopify: sitemap_pages, _collections, _blogs, _products; Yoast and
 * WordPress: page-, category-, post-, product-sitemap)
 */
export function orderDemoSitemaps(sitemaps: string[]): string[] {
  const rank = (url: string) => {
    const name = new URL(url).pathname.toLowerCase();
    // Shopify's files for AI agents, not pages
    if (/agentic/.test(name)) return 5;
    if (/product(?!_cat|-cat|_tag|-tag)/.test(name)) return 4;
    if (/page/.test(name)) return 0;
    if (/collection|categor|product_cat|product-cat/.test(name)) return 1;
    if (/blog|post|article/.test(name)) return 3;
    return 2;
  };
  return [...sitemaps].sort((a, b) => rank(a) - rank(b));
}

/** Articles, guides and news: help and stories, read after what the shop offers and charges */
const ARTICLE_PATH =
  /^\/(blogg?|blogs?|guider?|guides?|nyheter|news|artiklar|articles?|tips)(\/|$)/i;

/**
 * The pages a demo reads, in order: the home page first, articles and guides last, shorter
 * addresses before longer (sections before details); otherwise in the sitemaps' order, so a
 * blog's posts (its sitemap read last) come after the shop's pages at the same depth
 */
export function pickDemoPages(pages: string[]): string[] {
  const rank = (url: string) => {
    const { pathname } = new URL(url);
    const depth = pathname.split('/').filter(Boolean).length;
    return depth === 0 ? 0 : (ARTICLE_PATH.test(pathname) ? 1000 : 0) + depth;
  };
  return [...new Set(pages.filter(isDemoPage))].sort(
    (a, b) => rank(a) - rank(b),
  );
}

/**
 * The online store a site's sitemap shows, for the live product search: Shopify's
 * sitemap_products or `/products/` pages, WooCommerce's product sitemap or `/produkt/` and
 * `/product/` pages; null for a site without products
 */
export function storePlatform(
  pages: string[],
  sitemaps: string[],
): ChatProductPlatform | null {
  const paths = pages.map((url) => new URL(url).pathname);
  if (
    sitemaps.some((url) => /sitemap_products/i.test(url)) ||
    paths.some((path) => /^\/products\//i.test(path))
  ) {
    return 'shopify';
  }
  if (
    sitemaps.some((url) => /product-sitemap|posts-product/i.test(url)) ||
    paths.some((path) => /^\/(produkt|product)\//i.test(path))
  ) {
    return 'woocommerce';
  }
  return null;
}
