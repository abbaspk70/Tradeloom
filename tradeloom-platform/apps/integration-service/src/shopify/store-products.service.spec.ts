import {
  StoreProductsService,
  productCountSearch,
} from './store-products.service';

// The service imports ShopifyApiService for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

describe('productCountSearch', () => {
  it('counts active products by tag and product type, both quoted', () => {
    expect(
      productCountSearch({
        tag: 'iPhone 13 Reservdelar',
        productType: 'Skärm',
      }),
    ).toBe(
      'status:active AND tag:"iPhone 13 Reservdelar" AND product_type:"Skärm"',
    );
  });

  it('takes either one alone', () => {
    expect(productCountSearch({ tag: 'Galaxy S24' })).toBe(
      'status:active AND tag:"Galaxy S24"',
    );
    expect(productCountSearch({ productType: 'Batteri' })).toBe(
      'status:active AND product_type:"Batteri"',
    );
  });

  it('escapes quotes and backslashes, so a value cannot add search terms', () => {
    expect(productCountSearch({ tag: 'a" OR tag:"b\\' })).toBe(
      'status:active AND tag:"a\\" OR tag:\\"b\\\\"',
    );
  });
});

describe('StoreProductsService.count', () => {
  it('counts in the tenant’s store and returns the search it ran', async () => {
    const credentials = { shopDomain: 'x.myshopify.com' };
    const connection = {
      credentials: jest.fn().mockResolvedValue(credentials),
    };
    const shopifyApi = {
      countProducts: jest
        .fn()
        .mockResolvedValue({ count: 11, precision: 'EXACT' }),
    };
    const service = new StoreProductsService(
      connection as never,
      shopifyApi as never,
    );

    await expect(service.count('t1', { tag: 'iPhone 13' })).resolves.toEqual({
      count: 11,
      precision: 'EXACT',
      query: 'status:active AND tag:"iPhone 13"',
    });
    expect(connection.credentials).toHaveBeenCalledWith('t1');
    expect(shopifyApi.countProducts).toHaveBeenCalledWith(
      credentials,
      'status:active AND tag:"iPhone 13"',
    );
  });
});
