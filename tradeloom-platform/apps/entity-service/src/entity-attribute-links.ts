import { Prisma } from '@prisma/client';
import { refuseUnassignPricedSizes } from './trade-in/priced-sizes';

/**
 * Marks an entity edited when its attribute values change: the values are the
 * entity's data, and an update draft made before the change is then skipped as stale.
 */
export async function touchEntity(
  db: Prisma.TransactionClient,
  tenantId: string,
  entityId: string,
): Promise<void> {
  await db.entity.updateMany({
    where: { id: entityId, tenantId },
    data: { updatedAt: new Date() },
  });
}

/**
 * Gives an entity exactly the given values of the given attributes, keeping its values
 * of every other attribute (CSV import, entity drafts). A storage size with a trade-in
 * price stays assigned: taking it away is refused.
 */
export async function replaceAttributeLinks(
  tx: Prisma.TransactionClient,
  tenantId: string,
  entityId: string,
  attributeIds: string[],
  attributeValueIds: string[],
): Promise<void> {
  const ofAttributes = {
    attributeValue: { attributeId: { in: attributeIds } },
  };
  await refuseUnassignPricedSizes(tx, tenantId, entityId, {
    ...ofAttributes,
    attributeValueId: { notIn: attributeValueIds },
  });
  await tx.entityAttributeValue.deleteMany({
    where: { tenantId, entityId, ...ofAttributes },
  });
  await tx.entityAttributeValue.createMany({
    data: attributeValueIds.map((attributeValueId) => ({
      tenantId,
      entityId,
      attributeValueId,
    })),
  });
  await touchEntity(tx, tenantId, entityId);
}
