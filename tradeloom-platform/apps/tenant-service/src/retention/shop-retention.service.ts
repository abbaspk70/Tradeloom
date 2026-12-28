import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  MAX_LIST_RESULTS,
  PrismaService,
  RETENTION_UPCOMING_DAYS,
  afterDays,
  afterMonths,
  capped,
  getErrorMessage,
  getErrorStack,
  retentionTakesEffectAt,
} from '@app/shared';
import type {
  RetentionSettings,
  SaveRetentionSettingsDto,
  ShopDeletionReason,
  UpcomingShopDeletion,
} from '@app/shared';

const SETTINGS_ID = 1;
// The screen lists this many of the shops due; the rest are counted
const UPCOMING_LISTED = 100;

const settingsSelect = {
  rejectedSignupDays: true,
  endedShopMonths: true,
  tradeInClosedMonths: true,
  tradeInOpenMonths: true,
  updatedAt: true,
} satisfies Prisma.RetentionSettingsSelect;
type SettingsRow = Prisma.RetentionSettingsGetPayload<{
  select: typeof settingsSelect;
}>;

// The operator's own shop is never deleted, whatever its state
const notTheOperators: Prisma.TenantWhereInput = {
  users: { none: { role: 'SUPER_ADMIN' } },
};

/** Shops rejected before `cutoff` */
const rejectedBefore = (cutoff: Date): Prisma.TenantWhereInput => ({
  approval: 'rejected',
  reviewedAt: { lte: cutoff },
  ...notTheOperators,
});

/** Shops whose subscription ended before `cutoff` (and has not started again) */
const endedBefore = (cutoff: Date): Prisma.TenantWhereInput => ({
  subscription: { state: 'ended', endedAt: { lte: cutoff } },
  ...notTheOperators,
});

/**
 * The operator's retention periods and the deletion of whole shops they decide
 * (docs/design/personal-data.md): a rejected signup `rejectedSignupDays` after the
 * rejection, an ended shop `endedShopMonths` after it ended. Deleting the tenant takes
 * every row of the shop with it (database cascades); its payments stay without it.
 * The trade-in periods are entity-service's to apply.
 */
@Injectable()
export class ShopRetentionService {
  private readonly logger = new Logger(ShopRetentionService.name);

  constructor(private readonly prisma: PrismaService) {}

  async get(now = new Date()): Promise<RetentionSettings> {
    const row = await this.settings();
    const effectiveAt = retentionTakesEffectAt(row.updatedAt);
    const due = capped(
      await this.due(
        row,
        afterDays(now, RETENTION_UPCOMING_DAYS),
        MAX_LIST_RESULTS,
      ),
      'shopRetention.upcoming',
    );
    // Nothing goes before a saved change counts
    const upcoming = due.map((shop): UpcomingShopDeletion => ({
      ...shop,
      deletesAt: new Date(
        Math.max(new Date(shop.deletesAt).getTime(), effectiveAt.getTime()),
      ).toISOString(),
    }));
    return {
      ...row,
      updatedAt: row.updatedAt.toISOString(),
      takesEffectAt: effectiveAt > now ? effectiveAt.toISOString() : null,
      upcoming: upcoming.slice(0, UPCOMING_LISTED),
      upcomingTotal: upcoming.length,
    };
  }

  async save(dto: SaveRetentionSettingsDto): Promise<RetentionSettings> {
    await this.prisma.retentionSettings.update({
      where: { id: SETTINGS_ID },
      data: dto,
    });
    this.logger.log({ event: 'retention_settings_saved', ...dto });
    return this.get();
  }

  /**
   * Deletes the shops whose time has come. Waits while a saved change is younger than
   * RETENTION_CHANGE_DELAY_HOURS. Each delete repeats its condition, so a shop approved
   * or paying again meanwhile stays; running twice deletes nothing twice.
   */
  async deleteDue(now = new Date()): Promise<number> {
    const row = await this.settings();
    if (retentionTakesEffectAt(row.updatedAt) > now) {
      this.logger.log({ event: 'shop_retention_waiting_for_change' });
      return 0;
    }
    let deleted = 0;
    let failed = 0;
    for (const shop of await this.due(row, now)) {
      try {
        const where =
          shop.reason === 'rejected_signup'
            ? rejectedBefore(afterDays(now, -(row.rejectedSignupDays ?? 0)))
            : endedBefore(afterMonths(now, -(row.endedShopMonths ?? 0)));
        const { count } = await this.prisma.tenant.deleteMany({
          where: { id: shop.tenantId, ...where },
        });
        if (count === 0) continue;
        deleted++;
        this.logger.log({
          event: 'shop_deleted_by_retention',
          tenantId: shop.tenantId,
          reason: shop.reason,
        });
      } catch (error) {
        failed++;
        this.logger.error(
          `Deleting shop ${shop.tenantId} (${shop.reason}) failed: ${getErrorMessage(error)}`,
          getErrorStack(error),
        );
      }
    }
    if (deleted > 0 || failed > 0) {
      this.logger.log({ event: 'shop_retention_done', deleted, failed });
    }
    return deleted;
  }

  private settings(): Promise<SettingsRow> {
    return this.prisma.retentionSettings.findUniqueOrThrow({
      where: { id: SETTINGS_ID },
      select: settingsSelect,
    });
  }

  /** The shops due for deletion by `until`, soonest first */
  private async due(
    row: SettingsRow,
    until: Date,
    take?: number,
  ): Promise<UpcomingShopDeletion[]> {
    const [rejected, ended] = await Promise.all([
      this.rejectedDue(row.rejectedSignupDays, until, take),
      this.endedDue(row.endedShopMonths, until, take),
    ]);
    return [...rejected, ...ended].sort((a, b) =>
      a.deletesAt.localeCompare(b.deletesAt),
    );
  }

  private async rejectedDue(
    days: number | null,
    until: Date,
    take?: number,
  ): Promise<UpcomingShopDeletion[]> {
    if (days === null) return [];
    const shops = await this.prisma.tenant.findMany({
      where: rejectedBefore(afterDays(until, -days)),
      select: { id: true, name: true, reviewedAt: true },
      orderBy: [{ reviewedAt: 'asc' }, { id: 'asc' }],
      take,
    });
    return shops.flatMap((shop) =>
      shop.reviewedAt
        ? [deletion(shop, 'rejected_signup', afterDays(shop.reviewedAt, days))]
        : [],
    );
  }

  private async endedDue(
    months: number | null,
    until: Date,
    take?: number,
  ): Promise<UpcomingShopDeletion[]> {
    if (months === null) return [];
    const shops = await this.prisma.tenant.findMany({
      where: endedBefore(afterMonths(until, -months)),
      select: {
        id: true,
        name: true,
        subscription: { select: { endedAt: true } },
      },
      orderBy: [{ subscription: { endedAt: 'asc' } }, { id: 'asc' }],
      take,
    });
    return shops.flatMap((shop) => {
      const endedAt = shop.subscription?.endedAt;
      return endedAt
        ? [deletion(shop, 'ended_shop', afterMonths(endedAt, months))]
        : [];
    });
  }
}

const deletion = (
  shop: { id: string; name: string },
  reason: ShopDeletionReason,
  deletesAt: Date,
): UpcomingShopDeletion => ({
  tenantId: shop.id,
  name: shop.name,
  reason,
  deletesAt: deletesAt.toISOString(),
});
