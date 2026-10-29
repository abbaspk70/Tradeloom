import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ImageService } from './image.service';
import { ImageQueueService } from './image-queue.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { ImageUploadJob, UploadFromUrlBody } from '@app/shared';

@Controller()
export class ImageController {
  constructor(
    private readonly imageService: ImageService,
    private readonly imageQueueService: ImageQueueService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL)
  uploadFromUrl(
    @Payload()
    data: { tenantId: string } & UploadFromUrlBody,
  ) {
    return this.imageService.uploadFromUrl(
      data.tenantId,
      data.sourceUrl,
      data.folder,
      data.publicId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_BULK_UPLOAD_FROM_URLS)
  bulkUploadFromUrls(
    @Payload() data: { tenantId: string; items: UploadFromUrlBody[] },
  ) {
    return this.imageService.bulkUploadFromUrls(data.tenantId, data.items);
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
  deleteImage(@Payload() data: { tenantId: string; publicId: string }) {
    return this.imageService.deleteByPublicId(data.tenantId, data.publicId);
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_GET_INFO)
  getImageInfo(@Payload() data: { tenantId: string; publicId: string }) {
    return this.imageService.getImageInfo(data.tenantId, data.publicId);
  }
}
