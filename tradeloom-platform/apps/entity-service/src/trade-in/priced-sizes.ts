import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Refuses taking storage sizes away from a device while it has trade-in prices for
 * them: a device is priced only for its assigned sizes (docs/design/trade-in.md).
 * `removed` matches the prices of the sizes the write takes away.
 */
export async function refuseUnassignPricedSizes(
  db: Prisma.TransactionClient,
  tenantId: string,
  entityId: string,
  removed: Prisma.TradeInBasePriceWhereInput,
): Promise<void> {
  const priced = await db.tradeInBasePrice.findMany({
    where: {
      AND: [removed, { tenantId, entityId, attributeValueId: { not: null } }],
    },
    select: { attributeValue: { select: { label: true } } },
  });
  if (priced.length === 0) return;
  const labels = priced.map((row) => row.attributeValue?.label).join(', ');
  throw new ConflictException(
    `The device has trade-in prices for ${labels}. Remove those prices (Trade-in → Base prices) before unassigning those values.`,
  );
}
