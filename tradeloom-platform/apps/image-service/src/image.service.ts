import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  v2 as CloudinaryAPI,
  UploadApiOptions,
  UploadApiResponse,
} from 'cloudinary';
import {
  IMAGE_UPLOAD_FORMATS,
  getErrorMessage,
  getErrorStack,
} from '@app/shared';
import type {
  ImageFolder,
  StoredImage,
  SignedImageUpload,
  UploadedImage,
  UploadFromUrlBody,
} from '@app/shared';

// The Cloudinary SDK types these responses as any; only the fields read here
interface CloudinaryDestroyResult {
  result: string; // 'ok' | 'not found'
}
type CloudinaryResource = Pick<
  UploadApiResponse,
  'secure_url' | 'public_id' | 'width' | 'height' | 'format' | 'bytes'
>;

interface CloudinaryResourcesPage {
  resources: Array<
    Pick<UploadApiResponse, 'public_id' | 'secure_url' | 'bytes' | 'created_at'>
  >;
  next_cursor?: string;
}

// Cloudinary's Admin API returns at most 500 resources per request
const LIST_PAGE_SIZE = 500;

export interface BulkUploadResult {
  success: UploadedImage[];
  errors: Array<{ sourceUrl: string; error: string }>;
}

@Injectable()
export class ImageService {
  private readonly logger = new Logger(ImageService.name);

  private readonly cloudName: string | undefined;
  private readonly apiKey: string | undefined;
  private readonly apiSecret: string | undefined;

  constructor(private readonly configService: ConfigService) {
    this.cloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME');
    this.apiKey = this.configService.get<string>('CLOUDINARY_API_KEY');
    this.apiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET');
    CloudinaryAPI.config({
      cloud_name: this.cloudName,
      api_key: this.apiKey,
      api_secret: this.apiSecret,
    });
  }

  /**
   * Permission for the browser to upload one image straight to Cloudinary, into the
   * tenant's folder (`<tenantId>/<folder>`) and in an image format only. The secret
   * stays here: the browser gets the signature, which Cloudinary checks against the
   * folder, the formats and the time, and refuses after an hour.
   */
  signUpload(tenantId: string, folder: ImageFolder): SignedImageUpload {
    if (!this.cloudName || !this.apiKey || !this.apiSecret) {
      throw new ServiceUnavailableException(
        'Image uploads are not set up (no Cloudinary account configured)',
      );
    }
    const params = {
      timestamp: Math.round(Date.now() / 1000),
      folder: `${tenantId}/${folder}`,
      allowed_formats: IMAGE_UPLOAD_FORMATS.join(','),
    };
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${this.cloudName}/image/upload`,
      apiKey: this.apiKey,
      timestamp: params.timestamp,
      signature: CloudinaryAPI.utils.api_sign_request(params, this.apiSecret),
      folder: params.folder,
      allowedFormats: params.allowed_formats,
    };
  }

  /**
   * Upload an image from a URL to Cloudinary, under the tenant's folder
   * @param tenantId - Every image is stored under `{tenantId}/`; delete and info rely on it
   * @param sourceUrl - The URL of the image to upload
   * @param folder - Optional folder to organize images (e.g., 'entities', 'nodes')
   * @param publicId - Optional custom name for the image (e.g., slug). If not provided, extracts from URL or generates unique.
   */
  async uploadFromUrl(
    tenantId: string,
    sourceUrl: string,
    folder?: string | null,
    publicId?: string | null,
  ): Promise<UploadedImage> {
    try {
      if (!sourceUrl || sourceUrl.trim() === '') {
        throw new BadRequestException('Source URL is required');
      }

      const uploadOptions: UploadApiOptions = {
        resource_type: 'image',
        overwrite: true, // Allow overwriting if same publicId is used
        folder: folder ? `${tenantId}/${folder}` : tenantId,
      };

      // Use custom publicId if provided, otherwise extract filename from URL
      if (publicId) {
        // Sanitize the publicId to be Cloudinary-safe
        uploadOptions.public_id = this.sanitizePublicId(publicId);
        uploadOptions.unique_filename = false;
      } else {
        // Try to extract filename from URL
        const extractedName = this.extractFilenameFromUrl(sourceUrl);
        if (extractedName) {
          uploadOptions.public_id = this.sanitizePublicId(extractedName);
          uploadOptions.unique_filename = false;
        } else {
          uploadOptions.unique_filename = true;
        }
      }

      const result: UploadApiResponse = await CloudinaryAPI.uploader.upload(
        sourceUrl,
        uploadOptions,
      );

      return {
        url: result.secure_url,
        publicId: result.public_id,
        width: result.width,
        height: result.height,
        format: result.format,
        bytes: result.bytes,
      };
    } catch (error) {
      this.logger.error(
        `Failed to upload image from URL: ${sourceUrl}`,
        getErrorStack(error),
      );
      throw new BadRequestException(
        getErrorMessage(error, `Failed to upload image from URL: ${sourceUrl}`),
      );
    }
  }

  /**
   * Sanitize a string to be a valid Cloudinary public_id
   */
  private sanitizePublicId(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-') // Replace invalid chars with dash
      .replace(/-+/g, '-') // Collapse multiple dashes
      .replace(/^-|-$/g, ''); // Remove leading/trailing dashes
  }

  /**
   * Extract filename (without extension) from a URL
   */
  private extractFilenameFromUrl(url: string): string | null {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const filename = pathname.split('/').pop();
      if (filename) {
        // Remove extension
        const nameWithoutExt = filename.replace(/\.[^.]+$/, '');
        if (nameWithoutExt && nameWithoutExt.length > 0) {
          return nameWithoutExt;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Bulk upload images from URLs to Cloudinary
   */
  async bulkUploadFromUrls(
    tenantId: string,
    items: UploadFromUrlBody[],
  ): Promise<BulkUploadResult> {
    const success: UploadedImage[] = [];
    const errors: Array<{ sourceUrl: string; error: string }> = [];

    for (const item of items) {
      try {
        if (!item.sourceUrl || item.sourceUrl.trim() === '') {
          continue; // Skip empty URLs
        }

        const result = await this.uploadFromUrl(
          tenantId,
          item.sourceUrl,
          item.folder,
          item.publicId,
        );
        success.push(result);
      } catch (error) {
        errors.push({
          sourceUrl: item.sourceUrl,
          error: getErrorMessage(error),
        });
      }
    }

    return { success, errors };
  }

  /**
   * Delete an image from Cloudinary by public ID
   */
  /**
   * Every image in the tenant's Cloudinary folder (all pages of the Admin API; the
   * free plan allows 500 Admin API calls an hour). A 503 without an account key.
   */
  async listTenantImages(tenantId: string): Promise<StoredImage[]> {
    if (!this.cloudName || !this.apiKey || !this.apiSecret) {
      throw new ServiceUnavailableException('Image storage is not set up');
    }
    const images: StoredImage[] = [];
    let cursor: string | undefined;
    do {
      const page = (await CloudinaryAPI.api.resources({
        type: 'upload',
        resource_type: 'image',
        prefix: `${tenantId}/`,
        max_results: LIST_PAGE_SIZE,
        ...(cursor && { next_cursor: cursor }),
      })) as CloudinaryResourcesPage;
      images.push(
        ...page.resources.map((resource) => ({
          publicId: resource.public_id,
          url: resource.secure_url,
          createdAt: resource.created_at,
          bytes: resource.bytes,
        })),
      );
      cursor = page.next_cursor;
    } while (cursor);
    return images;
  }

  async deleteByPublicId(tenantId: string, publicId: string): Promise<boolean> {
    this.assertOwnedByTenant(tenantId, publicId);
    try {
      const result = (await CloudinaryAPI.uploader.destroy(
        publicId,
      )) as CloudinaryDestroyResult;
      return result.result === 'ok';
    } catch (error) {
      this.logger.error(
        `Failed to delete image: ${publicId}`,
        getErrorStack(error),
      );
      throw new BadRequestException(
        getErrorMessage(error, `Failed to delete image: ${publicId}`),
      );
    }
  }

  /**
   * Get image info from Cloudinary
   */
  async getImageInfo(
    tenantId: string,
    publicId: string,
  ): Promise<UploadedImage | null> {
    this.assertOwnedByTenant(tenantId, publicId);
    try {
      const result = (await CloudinaryAPI.api.resource(
        publicId,
      )) as CloudinaryResource;
      return {
        url: result.secure_url,
        publicId: result.public_id,
        width: result.width,
        height: result.height,
        format: result.format,
        bytes: result.bytes,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get image info: ${publicId}`,
        getErrorStack(error),
      );
      return null;
    }
  }

  /**
   * Images are stored under `{tenantId}/`, so the public id itself shows the owner.
   * Another tenant's image is reported as not found, like a missing database row.
   */
  private assertOwnedByTenant(tenantId: string, publicId: string): void {
    const segments = publicId.split('/');
    if (segments[0] !== tenantId || segments.includes('..')) {
      throw new NotFoundException('Image not found');
    }
  }
}
