import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, apiError } from '@app/shared';

/**
 * Deleting demo shops (docs/design/go-to-market.md → M3): the operator's Delete, and every
 * demo past its `demoUntil` without an open hand-over. Deleting the tenant takes every row
 * of the shop with it (database cascades). Each delete repeats its condition, so a demo
 * handed over meanwhile (auth-service clears `demoUntil`) stays.
 */
@Injectable()
export class DemoShopsService {
  private readonly logger = new Logger(DemoShopsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async delete(tenantId: string): Promise<{ success: true }> {
    const { count } = await this.prisma.tenant.deleteMany({
      where: { id: tenantId, demoUntil: { not: null } },
    });
    if (count === 0) throw new NotFoundException(apiError('demoNotFound'));
    this.logger.log({ event: 'demo_deleted', tenantId });
    return { success: true };
  }

  async deleteExpired(now = new Date()): Promise<number> {
    const where = {
      demoUntil: { lte: now },
      // An open invitation waits for its answer; an expired one does not
      teamInvites: { none: { expiresAt: { gt: now } } },
    } satisfies Prisma.TenantWhereInput;
    const due = await this.prisma.tenant.findMany({
      where,
      select: { id: true },
    });
    let deleted = 0;
    for (const { id } of due) {
      const { count } = await this.prisma.tenant.deleteMany({
        where: { id, ...where },
      });
      if (count === 0) continue;
      deleted++;
      this.logger.log({ event: 'demo_expired_deleted', tenantId: id });
    }
    return deleted;
  }
}
