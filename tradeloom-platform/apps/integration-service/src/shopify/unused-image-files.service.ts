import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  capped,
  getErrorMessage,
  imageAddressesInUse,
  MAX_LIST_RESULTS,
  PrismaService,
} from '@app/shared';
import type {
  DeleteUnusedImageFilesResult,
  UnusedImageFiles,
} from '@app/shared';
import { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import type { ShopifyCredentials } from '../providers/shopify/shopify-api.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';

// Sync statuses after which a store entry may still show a file it no longer should
const UNFINISHED_SYNC = ['pending', 'syncing', 'failed'] as const;

/**
 * Images Tradeloom uploaded to Shopify Files (`shopify_image_gid`, one file per
 * address) that no record uses any more: replaced or removed images, deleted
 * records (docs/design/images.md, step 4). A report first; files are deleted only
 * when the user chooses them, and only those still unused then.
 */
@Injectable()
export class UnusedImageFilesService {
  private readonly logger = new Logger(UnusedImageFilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly shopifyApi: ShopifyApiService,
    private readonly connectionCredentials: ConnectionCredentialsService,
  ) {}

  async report(
    tenantId: string,
    connectionId: string,
  ): Promise<UnusedImageFiles> {
    await this.connection(tenantId, connectionId);
    const [uploads, used, notSyncedRecords] = await Promise.all([
      this.uploads(tenantId),
      this.usedAddresses(tenantId),
      this.prisma.syncResource.count({
        where: {
          tenantId,
          provider: 'shopify',
          resourceType: { in: ['entity', 'node', 'service'] },
          syncStatus: { in: [...UNFINISHED_SYNC] },
        },
      }),
    ]);
    const unused = uploads.filter((row) => !used.has(row.externalHandle ?? ''));
    return {
      files: capped(
        unused.slice(0, MAX_LIST_RESULTS).map((row) => ({
          id: row.id,
          fileGid: row.externalId ?? '',
          url: row.externalHandle ?? '',
          uploadedAt: row.createdAt.toISOString(),
        })),
        'unusedImageFiles.report',
      ),
      inUse: uploads.length - unused.length,
      notSyncedRecords,
    };
  }

  async delete(
    tenantId: string,
    connectionId: string,
    ids: string[],
  ): Promise<DeleteUnusedImageFilesResult> {
    const credentials = await this.connection(tenantId, connectionId);
    // Checked again now: an image may be in use again since the report
    const [uploads, used] = await Promise.all([
      this.uploads(tenantId, ids),
      this.usedAddresses(tenantId),
    ]);
    const chosen = uploads.filter((row) => !used.has(row.externalHandle ?? ''));
    const result: DeleteUnusedImageFilesResult = {
      deleted: 0,
      skipped: ids.length - chosen.length,
      failed: [],
    };
    for (const row of chosen) {
      const url = row.externalHandle ?? '';
      try {
        const answer = await this.shopifyApi.deleteFiles(credentials, [
          row.externalId ?? '',
        ]);
        if (!answer.deleted.includes(row.externalId ?? '')) {
          throw new Error(answer.errors.join(', ') || 'Shopify kept the file');
        }
        await this.prisma.syncResource.deleteMany({
          where: { id: row.id, tenantId },
        });
        result.deleted++;
        this.logger.log({
          event: 'image_file_deleted',
          tenantId,
          fileGid: row.externalId,
        });
      } catch (error) {
        const message = getErrorMessage(error);
        result.failed.push({ id: row.id, url, error: message });
        this.logger.warn({
          event: 'image_file_delete_failed',
          tenantId,
          fileGid: row.externalId,
          reason: message,
        });
      }
    }
    return result;
  }

  private async connection(
    tenantId: string,
    connectionId: string,
  ): Promise<ShopifyCredentials> {
    const connection = await this.prisma.externalConnection.findFirst({
      where: { id: connectionId, tenantId, provider: 'shopify' },
    });
    if (!connection) {
      throw new NotFoundException(
        `Shopify connection ${connectionId} not found`,
      );
    }
    // Also the report: a list of files nothing can delete would only mislead
    return this.connectionCredentials.forStore<ShopifyCredentials>(connection);
  }

  // The files uploaded for the tenant (all, or the chosen ones)
  private uploads(tenantId: string, ids?: string[]) {
    return this.prisma.syncResource.findMany({
      where: {
        tenantId,
        provider: 'shopify',
        resourceType: 'image',
        targetType: 'file',
        externalId: { not: null },
        ...(ids && { id: { in: ids } }),
      },
      select: {
        id: true,
        externalId: true,
        externalHandle: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  private async usedAddresses(tenantId: string): Promise<Set<string>> {
    return new Set(await imageAddressesInUse(this.prisma, tenantId));
  }
}
