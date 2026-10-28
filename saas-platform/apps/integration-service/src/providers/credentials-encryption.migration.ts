import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { getErrorMessage, PrismaService } from '@app/shared';
import { Prisma } from '@prisma/client';
import { ConnectionCredentialsService } from './connection-credentials.service';

/**
 * On startup, encrypts connection secrets that are still plaintext and re-encrypts
 * secrets under a non-active key (after a key rotation). Idempotent: rows that are
 * already up to date are not written. Replaces a manual backfill script, so every
 * environment is migrated by simply deploying with DATA_ENCRYPTION_KEYS set.
 */
@Injectable()
export class CredentialsEncryptionMigration implements OnApplicationBootstrap {
  private readonly logger = new Logger(CredentialsEncryptionMigration.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: ConnectionCredentialsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // The table holds at most one connection per provider per tenant
    const connections = await this.prisma.externalConnection.findMany({
      select: { id: true, tenantId: true, provider: true, credentials: true },
    });
    let resealed = 0;
    for (const connection of connections) {
      if (!this.credentials.needsResealing(connection)) {
        continue;
      }
      try {
        await this.prisma.externalConnection.update({
          where: { id: connection.id },
          data: {
            credentials: this.credentials.reseal(
              connection,
            ) as Prisma.InputJsonValue,
          },
        });
        resealed++;
      } catch (error) {
        // One unreadable row must not stop the service; it stays as it is and is retried next start
        this.logger.error(
          `Could not encrypt credentials of connection ${connection.id}: ${getErrorMessage(error)}`,
        );
      }
    }
    if (resealed > 0) {
      this.logger.log(`Encrypted credentials of ${resealed} connection(s)`);
    }
  }
}
