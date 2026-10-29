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
import { firstValueFrom } from 'rxjs';
import {
  BulkUploadFromUrlsSchema,
  MESSAGE_PATTERNS,
  SERVICES,
  UploadFromUrlSchema,
} from '@app/shared';
import type { BulkUploadFromUrlsBody, UploadFromUrlBody } from '@app/shared';
import { TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import { ZodBody } from '../decorators/zod.decorator';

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
    return firstValueFrom(
      this.imageClient.send(MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL, {
        sourceUrl: dto.sourceUrl,
        folder: dto.folder,
        publicId: dto.publicId,
        tenantId,
      }),
    );
  }

  @Post('bulk-upload-from-urls')
  async bulkUploadFromUrls(
    @TenantId() tenantId: string,
    @ZodBody(BulkUploadFromUrlsSchema) dto: BulkUploadFromUrlsBody,
  ) {
    return firstValueFrom(
      this.imageClient.send(MESSAGE_PATTERNS.IMAGE_BULK_UPLOAD_FROM_URLS, {
        items: dto.items,
        tenantId,
      }),
    );
  }

  @Delete(':publicId')
  async deleteImage(
    @TenantId() tenantId: string,
    @Param('publicId') publicId: string,
  ) {
    return firstValueFrom(
      this.imageClient.send(MESSAGE_PATTERNS.IMAGE_DELETE, {
        tenantId,
        publicId,
      }),
    );
  }

  @Get(':publicId')
  async getImageInfo(
    @TenantId() tenantId: string,
    @Param('publicId') publicId: string,
  ) {
    return firstValueFrom(
      this.imageClient.send(MESSAGE_PATTERNS.IMAGE_GET_INFO, {
        tenantId,
        publicId,
      }),
    );
  }
}
