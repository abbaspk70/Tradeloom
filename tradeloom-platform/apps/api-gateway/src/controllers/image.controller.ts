import {
  Controller,
  Post,
  Delete,
  Get,
  Param,
  Inject,
  UseGuards,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  BulkUploadFromUrlsSchema,
  ImageCopyFailureQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
  SignImageUploadSchema,
  UploadFromUrlSchema,
  sendMessage,
} from '@app/shared';
import type {
  BulkUploadFromUrlsBody,
  ImageCopyFailureQuery,
  SignImageUploadBody,
  UploadFromUrlBody,
} from '@app/shared';
import { TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

@Controller('images')
@UseGuards(TenantGuard)
export class ImageController {
  constructor(
    @Inject(SERVICES.IMAGE) private readonly imageClient: ClientProxy,
  ) {}

  @Post('upload-from-url')
  async uploadFromUrl(
    @TenantId() tenantId: string,
    @ZodBody(UploadFromUrlSchema) dto: UploadFromUrlBody,
  ) {
    return sendMessage(
      this.imageClient,
      MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL,
      {
        sourceUrl: dto.sourceUrl,
        folder: dto.folder,
        publicId: dto.publicId,
        tenantId,
      },
    );
  }

  // A form's file goes from the browser straight to Cloudinary with this signature
  @Post('sign-upload')
  async signUpload(
    @TenantId() tenantId: string,
    @ZodBody(SignImageUploadSchema) dto: SignImageUploadBody,
  ) {
    return sendMessage(this.imageClient, MESSAGE_PATTERNS.IMAGE_SIGN_UPLOAD, {
      tenantId,
      folder: dto.folder,
    });
  }

  @Post('bulk-upload-from-urls')
  async bulkUploadFromUrls(
    @TenantId() tenantId: string,
    @ZodBody(BulkUploadFromUrlsSchema) dto: BulkUploadFromUrlsBody,
  ) {
    return sendMessage(
      this.imageClient,
      MESSAGE_PATTERNS.IMAGE_BULK_UPLOAD_FROM_URLS,
      {
        items: dto.items,
        tenantId,
      },
    );
  }

  // Imported images whose copy to Cloudinary failed (before ':publicId', which
  // would match these paths too)
  @Get('copy-failures')
  async copyFailures(
    @TenantId() tenantId: string,
    @ZodQuery(ImageCopyFailureQuerySchema) query: ImageCopyFailureQuery,
  ) {
    return sendMessage(this.imageClient, MESSAGE_PATTERNS.IMAGE_COPY_FAILURES, {
      tenantId,
      resourceType: query.resourceType,
    });
  }

  @Delete('copy-failures/:id')
  async dismissCopyFailure(
    @TenantId() tenantId: string,
    @Param('id') id: string,
  ) {
    return sendMessage(
      this.imageClient,
      MESSAGE_PATTERNS.IMAGE_COPY_FAILURE_DISMISS,
      { tenantId, id },
    );
  }

  @Delete(':publicId')
  async deleteImage(
    @TenantId() tenantId: string,
    @Param('publicId') publicId: string,
  ) {
    return sendMessage(this.imageClient, MESSAGE_PATTERNS.IMAGE_DELETE, {
      tenantId,
      publicId,
    });
  }

  @Get(':publicId')
  async getImageInfo(
    @TenantId() tenantId: string,
    @Param('publicId') publicId: string,
  ) {
    return sendMessage(this.imageClient, MESSAGE_PATTERNS.IMAGE_GET_INFO, {
      tenantId,
      publicId,
    });
  }
}
