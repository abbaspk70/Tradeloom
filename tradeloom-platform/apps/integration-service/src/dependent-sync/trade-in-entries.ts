import type { PrismaService } from '@app/shared';

// The trade-in entry's texts, filled with the device's and its chain's names and its
// highest price in the shop's currency (loadTradeInPageTexts)
export const TRADE_IN_TEXT_FIELDS = [
  'description',
  'seoTitle',
  'seoDescription',
  'faq',
] as const;

/**
 * The devices among `entityIds` with a trade-in entry to sync: those with a base
 * price, and those whose entry was synced before (deleted or left without prices:
 * their job removes the entry).
 */
export async function tradeInEntries(
  prisma: PrismaService,
  tenantId: string,
  entityIds: string[],
): Promise<string[]> {
  if (entityIds.length === 0) return [];
  const [priced, synced] = await Promise.all([
    prisma.tradeInBasePrice.findMany({
      where: { tenantId, entityId: { in: entityIds } },
      select: { entityId: true },
      distinct: ['entityId'],
    }),
    prisma.syncResource.findMany({
      where: {
        tenantId,
        resourceType: 'trade_in',
        resourceId: { in: entityIds },
      },
      select: { resourceId: true },
    }),
  ]);
  return [
    ...new Set([
      ...priced.map((row) => row.entityId),
      ...synced.map((row) => row.resourceId),
    ]),
  ];
}
