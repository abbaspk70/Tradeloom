import { Injectable } from '@nestjs/common';
import type {
  ShopifyProductCount,
  ShopifyProductCountQuery,
} from '@app/shared';
import { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import { ActiveShopifyConnection } from './active-shopify-connection';

/**
 * Reads the store's own products (read-only), so a page is created only where the
 * store has products for it (docs/design/content-agent.md, design 3).
 */
@Injectable()
export class StoreProductsService {
  constructor(
    private readonly connection: ActiveShopifyConnection,
    private readonly shopifyApi: ShopifyApiService,
  ) {}

  async count(
    tenantId: string,
    query: ShopifyProductCountQuery,
  ): Promise<ShopifyProductCount> {
    const credentials = await this.connection.credentials(tenantId);
    const search = productCountSearch(query);
    const result = await this.shopifyApi.countProducts(credentials, search);
    return { ...result, query: search };
  }
}

/**
 * The Shopify search for active products with the tag and product type given. Values
 * are quoted, so spaces and colons stay part of them ("iPhone 13 Reservdelar").
 * Shopify matches tags without regard to case.
 */
export function productCountSearch(query: ShopifyProductCountQuery): string {
  const terms = ['status:active'];
  if (query.tag) terms.push(`tag:${quoted(query.tag)}`);
  if (query.productType)
    terms.push(`product_type:${quoted(query.productType)}`);
  return terms.join(' AND ');
}

function quoted(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}
