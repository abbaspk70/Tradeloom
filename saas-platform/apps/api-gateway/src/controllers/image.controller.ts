import {
  Controller,
  Post,
  Delete,
  Get,
  Body,
  Param,
  Inject,
  UseGuards,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { SERVICES, MESSAGE_PATTERNS } from '@app/shared';
import { TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';

interface UploadFromUrlDto {
  sourceUrl: string;
  folder?: string;
  publicId?: string;
}

interface BulkUploadFromUrlsDto {
  items: Array<{ sourceUrl: string; folder?: string; publicId?: string }>;
}

@Controller('images')
@UseGuards(TenantGuard)
export class ImageController {
  constructor(
    @Inject(SERVICES.IMAGE) private readonly imageClient: ClientProxy,
  ) {}

  @Post('upload-from-url')
  async uploadFromUrl(@TenantId() tenantId: string, @Body() dto: UploadFromUrlDto) {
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
  async bulkUploadFromUrls(@TenantId() tenantId: string, @Body() dto: BulkUploadFromUrlsDto) {
    return firstValueFrom(
      this.imageClient.send(MESSAGE_PATTERNS.IMAGE_BULK_UPLOAD_FROM_URLS, {
        items: dto.items,
        tenantId,
      }),
    );
  }

  @Delete(':publicId')
  async deleteImage(@Param('publicId') publicId: string) {
    return firstValueFrom(
      this.imageClient.send(MESSAGE_PATTERNS.IMAGE_DELETE, { publicId }),
    );
  }

  @Get(':publicId')
  async getImageInfo(@Param('publicId') publicId: string) {
    return firstValueFrom(
      this.imageClient.send(MESSAGE_PATTERNS.IMAGE_GET_INFO, { publicId }),
    );
  }
}

