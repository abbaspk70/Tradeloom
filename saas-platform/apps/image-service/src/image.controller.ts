import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ImageService, BulkUploadItem } from './image.service';
import { ImageQueueService } from './image-queue.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { ImageUploadJob } from '@app/shared';

@Controller()
export class ImageController {
  constructor(
    private readonly imageService: ImageService,
    private readonly imageQueueService: ImageQueueService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL)
  uploadFromUrl(
    @Payload()
    data: {
      sourceUrl: string;
      folder?: string;
      publicId?: string;
      tenantId?: string;
    },
  ) {
    return this.imageService.uploadFromUrl(
      data.sourceUrl,
      data.folder,
      data.publicId,
      data.tenantId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_BULK_UPLOAD_FROM_URLS)
  bulkUploadFromUrls(
    @Payload() data: { items: BulkUploadItem[]; tenantId?: string },
  ) {
    return this.imageService.bulkUploadFromUrls(data.items, data.tenantId);
  }

  /**
   * Queue a single image upload for async processing
   * Returns immediately, image is uploaded in background
   */
  @MessagePattern(MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD)
  async queueUpload(
    @Payload() data: ImageUploadJob,
  ): Promise<{ queued: boolean }> {
    await this.imageQueueService.queueImageUpload(data);
    return { queued: true };
  }

  /**
   * Queue multiple image uploads for async processing
   * Returns immediately, images are uploaded in background
   */
  @MessagePattern(MESSAGE_PATTERNS.IMAGE_QUEUE_BULK_UPLOAD)
  async queueBulkUpload(
    @Payload() data: { jobs: ImageUploadJob[] },
  ): Promise<{ queued: number }> {
    for (const job of data.jobs) {
      await this.imageQueueService.queueImageUpload(job);
    }
    return { queued: data.jobs.length };
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_DELETE)
  deleteImage(@Payload() data: { publicId: string }) {
    return this.imageService.deleteByPublicId(data.publicId);
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_GET_INFO)
  getImageInfo(@Payload() data: { publicId: string }) {
    return this.imageService.getImageInfo(data.publicId);
  }
}
