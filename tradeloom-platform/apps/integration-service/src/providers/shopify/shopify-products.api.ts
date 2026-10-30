import { Logger } from '@nestjs/common';
import type { ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

export class ShopifyProductsApi {
  private readonly logger = new Logger(ShopifyProductsApi.name);

  constructor(private readonly client: ShopifyGraphqlClient) {}

  /**
   * Delete a product from Shopify
   * @param credentials - Shopify API credentials
   * @param productId - The Shopify product GID to delete
   */
  async deleteProduct(
    credentials: ShopifyCredentials,
    productId: string,
  ): Promise<void> {
    const mutation = `
      mutation productDelete($input: ProductDeleteInput!) {
        productDelete(input: $input) {
          deletedProductId
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.client.graphql<{
      productDelete: {
        deletedProductId: string | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, { input: { id: productId } });

    if (data.productDelete.userErrors.length > 0) {
      const errors = data.productDelete.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to delete product: ${errors}`);
    }

    this.logger.log(`Deleted product ${productId}`);
  }
}
