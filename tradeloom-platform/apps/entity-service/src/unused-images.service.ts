import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProxy } from '@nestjs/microservices';
import {
  getErrorMessage,
  imageAddressesInUse,
  MESSAGE_PATTERNS,
  PrismaService,
  sendMessage,
  SERVICES,
  tenantImagePublicId,
} from '@app/shared';
import type {
  DeleteUnusedStoredImagesResult,
  UnusedStoredImages,
} from '@app/shared';

// An upload younger than this may belong to a form that is still open
const RECENT_MS = 24 * 60 * 60 * 1000;

/**
 * Images in the tenant's Cloudinary folder that no record uses: an upload in a form
 * that was then cancelled, files left from before replaced images were released
 * (docs/design/images.md, step 4). entity-service runs it because the entity owns
 * the image and may call image-service; it reads pages, node groups and service
 * types only to know what is in use. Deleted only when the user chooses them.
 */
@Injectable()
export class UnusedImagesService {
  private readonly logger = new Logger(UnusedImagesService.name);
  private readonly cloudName: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.IMAGE) private readonly imageClient: ClientProxy,
    config: ConfigService,
  ) {
    this.cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME') || undefined;
  }

  async report(
    tenantId: string,
    now: Date = new Date(),
  ): Promise<UnusedStoredImages> {
    const [stored, used] = await Promise.all([
      sendMessage(this.imageClient, MESSAGE_PATTERNS.IMAGE_LIST_TENANT, {
        tenantId,
      }),
      this.usedPublicIds(tenantId),
    ]);
    const unused = stored.filter((image) => !used.has(image.publicId));
    const isRecent = (createdAt: string) =>
      now.getTime() - new Date(createdAt).getTime() < RECENT_MS;
    return {
      images: unused
        .filter((image) => !isRecent(image.createdAt))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      inUse: stored.length - unused.length,
      recent: unused.filter((image) => isRecent(image.createdAt)).length,
    };
  }

  async delete(
    tenantId: string,
    publicIds: string[],
  ): Promise<DeleteUnusedStoredImagesResult> {
    // Checked again now: an image may be in use again since the report
    const used = await this.usedPublicIds(tenantId);
    const chosen = [...new Set(publicIds)].filter(
      (publicId) => publicId.startsWith(`${tenantId}/`) && !used.has(publicId),
    );
    const result: DeleteUnusedStoredImagesResult = {
      deleted: 0,
      skipped: publicIds.length - chosen.length,
      failed: [],
    };
    for (const publicId of chosen) {
      try {
        const deleted = await sendMessage(
          this.imageClient,
          MESSAGE_PATTERNS.IMAGE_DELETE,
          { tenantId, publicId },
        );
        if (deleted === false) throw new Error('Cloudinary did not find it');
        result.deleted++;
        this.logger.log({ event: 'unused_image_deleted', tenantId, publicId });
      } catch (error) {
        result.failed.push({ publicId, error: getErrorMessage(error) });
      }
    }
    return result;
  }

  private async usedPublicIds(tenantId: string): Promise<Set<string>> {
    const addresses = await imageAddressesInUse(this.prisma, tenantId);
    return new Set(
      addresses
        .map((url) => tenantImagePublicId(url, this.cloudName, tenantId))
        .filter((id): id is string => id !== null),
    );
  }
}
