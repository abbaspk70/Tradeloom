import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ImageService } from './image.service';
import { ImageQueueService } from './image-queue.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class ImageController {
  constructor(
    private readonly imageService: ImageService,
    private readonly imageQueueService: ImageQueueService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL)
  uploadFromUrl(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL>,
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
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_BULK_UPLOAD_FROM_URLS>,
  ) {
    return this.imageService.bulkUploadFromUrls(data.tenantId, data.items);
  }

  /**
   * Queue a single image upload for async processing
   * Returns immediately, image is uploaded in background
   */
  @MessagePattern(MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD)
  async queueUpload(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD>,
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
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_QUEUE_BULK_UPLOAD>,
  ): Promise<{ queued: number }> {
    for (const job of data.jobs) {
      await this.imageQueueService.queueImageUpload(job);
    }
    return { queued: data.jobs.length };
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_SIGN_UPLOAD)
  signUpload(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_SIGN_UPLOAD>,
  ) {
    return this.imageService.signUpload(data.tenantId, data.folder);
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_COPY_FAILURES)
  copyFailures(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_COPY_FAILURES>,
  ) {
    return this.imageQueueService.copyFailures(
      data.tenantId,
      data.resourceType,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_COPY_FAILURE_DISMISS)
  dismissCopyFailure(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_COPY_FAILURE_DISMISS>,
  ) {
    return this.imageQueueService.dismissCopyFailure(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_LIST_TENANT)
  listTenantImages(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_LIST_TENANT>,
  ) {
    return this.imageService.listTenantImages(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_DELETE)
  deleteImage(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_DELETE>,
  ) {
    return this.imageService.deleteByPublicId(data.tenantId, data.publicId);
  }

  @MessagePattern(MESSAGE_PATTERNS.IMAGE_GET_INFO)
  getImageInfo(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.IMAGE_GET_INFO>,
  ) {
    return this.imageService.getImageInfo(data.tenantId, data.publicId);
  }
}
