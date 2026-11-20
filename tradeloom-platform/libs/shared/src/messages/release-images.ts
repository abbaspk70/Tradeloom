import type { Logger } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import type { PrismaService } from '../prisma/prisma.service';
import { getErrorMessage } from '../utils/error-message';
import { tenantImagePublicId } from '../utils/images';
import { MESSAGE_PATTERNS } from '../constants';
import { sendMessage } from './message-payloads';

/**
 * Deletes from Cloudinary the tenant's own images a write let go of (a replaced or
 * cleared image, a deleted record's) once no entity or page in the tenant uses them
 * (docs/design/images.md, step 4). Call it after the write commits, with the images
 * the records had and, for a replacement, the ones they have now: a copy made from a
 * pasted address keeps the record's public id (its slug), so the new image can have
 * the old one's id and must not be deleted.
 *
 * Best effort: the store keeps its own copies (Shopify fetches or uploads them), so
 * a failed delete only leaves a file in Cloudinary; it is logged, never thrown.
 */
export async function releaseImages(
  deps: {
    imageClient: ClientProxy;
    prisma: PrismaService;
    logger: Pick<Logger, 'log' | 'warn'>;
    cloudName: string | undefined;
  },
  tenantId: string,
  released: (string | null | undefined)[],
  kept: (string | null | undefined)[] = [],
): Promise<void> {
  const keptIds = new Set(
    kept.map((url) => tenantImagePublicId(url, deps.cloudName, tenantId)),
  );
  const candidates = [
    ...new Set(
      released
        .map((url) => tenantImagePublicId(url, deps.cloudName, tenantId))
        .filter((id): id is string => id !== null && !keptIds.has(id)),
    ),
  ];
  for (const publicId of candidates) {
    try {
      // Any version and extension of the same public id
      const uses = { tenantId, image: { contains: `/${publicId}.` } };
      const [entities, nodes] = await Promise.all([
        deps.prisma.entity.count({ where: uses }),
        deps.prisma.node.count({ where: uses }),
      ]);
      if (entities + nodes > 0) continue;
      await sendMessage(deps.imageClient, MESSAGE_PATTERNS.IMAGE_DELETE, {
        tenantId,
        publicId,
      });
      deps.logger.log({ event: 'image_released', tenantId, publicId });
    } catch (error) {
      deps.logger.warn({
        event: 'image_release_failed',
        tenantId,
        publicId,
        reason: getErrorMessage(error),
      });
    }
  }
}
