import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  v2 as CloudinaryAPI,
  UploadApiOptions,
  UploadApiResponse,
} from 'cloudinary';
import { getErrorMessage, getErrorStack } from '@app/shared';
import type { UploadedImage, UploadFromUrlBody } from '@app/shared';

// The Cloudinary SDK types these responses as any; only the fields read here
interface CloudinaryDestroyResult {
  result: string; // 'ok' | 'not found'
}
type CloudinaryResource = Pick<
  UploadApiResponse,
  'secure_url' | 'public_id' | 'width' | 'height' | 'format' | 'bytes'
>;

export interface BulkUploadResult {
  success: UploadedImage[];
  errors: Array<{ sourceUrl: string; error: string }>;
}

@Injectable()
export class ImageService {
  private readonly logger = new Logger(ImageService.name);

  constructor(private readonly configService: ConfigService) {
    // Configure Cloudinary
    CloudinaryAPI.config({
      cloud_name: this.configService.get<string>('CLOUDINARY_CLOUD_NAME'),
      api_key: this.configService.get<string>('CLOUDINARY_API_KEY'),
      api_secret: this.configService.get<string>('CLOUDINARY_API_SECRET'),
    });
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
