import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  v2 as CloudinaryAPI,
  UploadApiOptions,
  UploadApiResponse,
  UploadApiErrorResponse,
} from 'cloudinary';
import { getErrorMessage } from '@app/shared';

export interface UploadResult {
  url: string;
  publicId: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
}

export interface BulkUploadItem {
  sourceUrl: string;
  folder?: string;
  publicId?: string;
  tenantId?: string;
}

export interface BulkUploadResult {
  success: UploadResult[];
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
   * Upload an image from a URL to Cloudinary
   * @param sourceUrl - The URL of the image to upload
   * @param folder - Optional folder to organize images (e.g., 'entities', 'nodes')
   * @param publicId - Optional custom name for the image (e.g., slug). If not provided, extracts from URL or generates unique.
   * @param tenantId - Optional tenant ID for multi-tenancy. When provided, images are stored under tenant-specific folders.
   */
  async uploadFromUrl(
    sourceUrl: string,
    folder?: string,
    publicId?: string,
    tenantId?: string,
  ): Promise<UploadResult> {
    try {
      if (!sourceUrl || sourceUrl.trim() === '') {
        throw new BadRequestException('Source URL is required');
      }

      const uploadOptions: UploadApiOptions = {
        resource_type: 'image',
        overwrite: true, // Allow overwriting if same publicId is used
      };

      // Build folder path with tenant isolation
      // Format: {tenantId}/{folder} or just {folder} if no tenantId
      const folderPath = this.buildFolderPath(folder, tenantId);
      if (folderPath) {
        uploadOptions.folder = folderPath;
      }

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
      this.logger.error(`Failed to upload image from URL: ${sourceUrl}`, error);
      throw new BadRequestException(
        getErrorMessage(error, `Failed to upload image from URL: ${sourceUrl}`),
      );
    }
  }

  /**
   * Build folder path with optional tenant isolation
   * @param folder - Base folder name (e.g., 'entities', 'nodes')
   * @param tenantId - Optional tenant ID for isolation
   * @returns Folder path in format: {tenantId}/{folder}, {tenantId}, {folder}, or undefined
   */
  private buildFolderPath(
    folder?: string,
    tenantId?: string,
  ): string | undefined {
    if (tenantId && folder) {
      return `${tenantId}/${folder}`;
    }
    if (tenantId) {
      return tenantId;
    }
    return folder;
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
   * @param items - Array of items to upload
   * @param tenantId - Optional tenant ID for multi-tenancy (can also be specified per item)
   */
  async bulkUploadFromUrls(
    items: BulkUploadItem[],
    tenantId?: string,
  ): Promise<BulkUploadResult> {
    const success: UploadResult[] = [];
    const errors: Array<{ sourceUrl: string; error: string }> = [];

    for (const item of items) {
      try {
        if (!item.sourceUrl || item.sourceUrl.trim() === '') {
          continue; // Skip empty URLs
        }

        // Use item-level tenantId if provided, otherwise use batch-level tenantId
        const itemTenantId = item.tenantId || tenantId;
        const result = await this.uploadFromUrl(
          item.sourceUrl,
          item.folder,
          item.publicId,
          itemTenantId,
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
  async deleteByPublicId(publicId: string): Promise<boolean> {
    try {
      const result = await CloudinaryAPI.uploader.destroy(publicId);
      return result.result === 'ok';
    } catch (error) {
      this.logger.error(`Failed to delete image: ${publicId}`, error);
      throw new BadRequestException(
        getErrorMessage(error, `Failed to delete image: ${publicId}`),
      );
    }
  }

  /**
   * Get image info from Cloudinary
   */
  async getImageInfo(publicId: string): Promise<UploadResult | null> {
    try {
      const result = await CloudinaryAPI.api.resource(publicId);
      return {
        url: result.secure_url,
        publicId: result.public_id,
        width: result.width,
        height: result.height,
        format: result.format,
        bytes: result.bytes,
      };
    } catch (error) {
      this.logger.error(`Failed to get image info: ${publicId}`, error);
      return null;
    }
  }
}
