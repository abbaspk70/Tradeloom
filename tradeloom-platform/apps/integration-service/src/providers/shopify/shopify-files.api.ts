import { Logger } from '@nestjs/common';
import { downloadPublicUrl } from '../safe-download';
import { REQUEST_TIMEOUT_MS } from './shopify-graphql.client';
import type { ShopifyCredentials } from './shopify-graphql.client';
import { ShopifyGraphqlClient } from './shopify-graphql.client';

// Shopify's own limit for image files
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export class ShopifyFilesApi {
  private readonly logger = new Logger(ShopifyFilesApi.name);

  constructor(private readonly client: ShopifyGraphqlClient) {}

  /**
   * Upload an image from URL to Shopify and get its GID
   * This uses Shopify's staged upload flow:
   * 1. Create staged upload
   * 2. Upload file to staged URL
   * 3. Create file record
   */
  async uploadImageFromUrl(
    credentials: ShopifyCredentials,
    imageUrl: string,
    filename?: string,
  ): Promise<{ id: string; url: string }> {
    // Step 1: Download the image. The URL comes from user data, so it must not
    // reach internal addresses, and size and time are capped.
    const image = await downloadPublicUrl(imageUrl, {
      maxBytes: MAX_IMAGE_BYTES,
      timeoutMs: REQUEST_TIMEOUT_MS,
    });
    if (!image.contentType.startsWith('image/')) {
      throw new Error(
        `${imageUrl} did not return an image (${image.contentType || 'no content type'})`,
      );
    }

    // Step 2: Create a staged upload for it and upload the bytes
    const stagedUpload = await this.createStagedUpload(
      credentials,
      filename || 'image.jpg',
      image.contentType,
    );
    const uploadResponse = await fetch(stagedUpload.url, {
      method: 'PUT',
      headers: stagedUpload.parameters
        .filter((p) => p.name !== 'key') // key is already in the URL
        .reduce((acc, p) => ({ ...acc, [p.name]: p.value }), {}),
      body: new Uint8Array(image.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!uploadResponse.ok) {
      throw new Error(
        `Failed to upload image to staged URL: ${uploadResponse.status}`,
      );
    }

    // Step 3: Create file record in Shopify
    return this.createFileFromStagedUpload(
      credentials,
      stagedUpload.resourceUrl,
    );
  }

  /**
   * Create a staged upload for a file
   */
  /**
   * Deletes files from Shopify Files. Returns the ids Shopify deleted and why the
   * others were refused (a file already gone is a refusal naming it).
   */
  async deleteFiles(
    credentials: ShopifyCredentials,
    fileIds: string[],
  ): Promise<{ deleted: string[]; errors: string[] }> {
    const mutation = `
      mutation fileDelete($fileIds: [ID!]!) {
        fileDelete(fileIds: $fileIds) {
          deletedFileIds
          userErrors { field message }
        }
      }
    `;
    const data = await this.client.graphql<{
      fileDelete: {
        deletedFileIds: string[] | null;
        userErrors: Array<{ field: string[] | null; message: string }>;
      };
    }>(credentials, mutation, { fileIds });
    return {
      deleted: data.fileDelete.deletedFileIds ?? [],
      errors: data.fileDelete.userErrors.map((error) => error.message),
    };
  }

  private async createStagedUpload(
    credentials: ShopifyCredentials,
    filename: string,
    mimeType: string,
  ): Promise<{
    url: string;
    resourceUrl: string;
    parameters: Array<{ name: string; value: string }>;
  }> {
    const mutation = `
      mutation stagedUploadsCreate($input: [StagedUploadInput!]!) {
        stagedUploadsCreate(input: $input) {
          stagedTargets {
            url
            resourceUrl
            parameters {
              name
              value
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.client.graphql<{
      stagedUploadsCreate: {
        stagedTargets: Array<{
          url: string;
          resourceUrl: string;
          parameters: Array<{ name: string; value: string }>;
        }>;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, {
      input: [
        {
          filename,
          mimeType,
          resource: 'FILE',
          httpMethod: 'PUT',
        },
      ],
    });

    if (data.stagedUploadsCreate.userErrors.length > 0) {
      const errors = data.stagedUploadsCreate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to create staged upload: ${errors}`);
    }

    if (
      !data.stagedUploadsCreate.stagedTargets ||
      data.stagedUploadsCreate.stagedTargets.length === 0
    ) {
      throw new Error('No staged upload target returned');
    }

    this.logger.log(`Created staged upload for ${filename}`);
    return data.stagedUploadsCreate.stagedTargets[0];
  }

  /**
   * Create a file record from a staged upload
   */
  private async createFileFromStagedUpload(
    credentials: ShopifyCredentials,
    resourceUrl: string,
  ): Promise<{ id: string; url: string }> {
    const mutation = `
      mutation fileCreate($files: [FileCreateInput!]!) {
        fileCreate(files: $files) {
          files {
            ... on MediaImage {
              id
              image {
                url
              }
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const data = await this.client.graphql<{
      fileCreate: {
        files: Array<{
          id: string;
          image?: {
            url: string;
          };
        }>;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(credentials, mutation, {
      files: [
        {
          alt: '',
          contentType: 'IMAGE',
          originalSource: resourceUrl,
        },
      ],
    });

    if (data.fileCreate.userErrors.length > 0) {
      const errors = data.fileCreate.userErrors
        .map((e) => e.message)
        .join(', ');
      throw new Error(`Failed to create file: ${errors}`);
    }

    if (!data.fileCreate.files || data.fileCreate.files.length === 0) {
      throw new Error('No file created');
    }

    const file = data.fileCreate.files[0];
    this.logger.log(`Created file in Shopify: ${file.id}`);

    return {
      id: file.id,
      url: file.image?.url || '',
    };
  }

  // ============================================================
  // SALES CHANNEL / PUBLICATION METHODS
  // ============================================================
}
