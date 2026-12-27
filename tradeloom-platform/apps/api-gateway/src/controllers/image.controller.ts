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
  DeleteUnusedStoredImagesSchema,
  ImageCopyFailureQuerySchema,
  MESSAGE_PATTERNS,
  SERVICES,
  SignImageUploadSchema,
  UploadFromUrlSchema,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  BulkUploadFromUrlsBody,
  DeleteUnusedStoredImagesBody,
  ImageCopyFailureQuery,
  SignImageUploadBody,
  UploadFromUrlBody,
} from '@app/shared';
import { TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { Roles } from '../decorators/roles.decorator';

@Controller('images')
@UseGuards(TenantGuard)
export class ImageController {
  constructor(
    @Inject(SERVICES.IMAGE) private readonly imageClient: ClientProxy,
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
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

  // Settings → Image storage, on every plan (a chat-only shop has its chat logo there).
  // entity-service builds the report: it knows every record that uses an image
  // (docs/design/images.md). Before ':publicId', which would take 'unused' as an id.
  @Get('unused')
  async unusedImages(@TenantId() tenantId: string) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_UNUSED_IMAGES,
      { tenantId },
    );
  }

  @Post('unused/delete')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async deleteUnusedImages(
    @TenantId() tenantId: string,
    @ZodBody(DeleteUnusedStoredImagesSchema) body: DeleteUnusedStoredImagesBody,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_DELETE_UNUSED_IMAGES,
      { tenantId, publicIds: body.publicIds },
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
