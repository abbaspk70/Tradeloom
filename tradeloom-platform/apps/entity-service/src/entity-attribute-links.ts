import { apiError } from '@app/shared';
import { BadRequestException } from '@nestjs/common';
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
 * Refuses (400) an entity holding two or more values of a one-value attribute
 * (`singleValue`, e.g. device category). Run inside the write's transaction, after
 * the links are written, so the throw undoes them; every link write calls it.
 */
export async function refuseSeveralValues(
  db: Prisma.TransactionClient,
  tenantId: string,
  entityId: string,
): Promise<void> {
  const links = await db.entityAttributeValue.findMany({
    where: {
      tenantId,
      entityId,
      attributeValue: { attribute: { singleValue: true } },
    },
    select: {
      attributeValue: {
        select: {
          label: true,
          attribute: { select: { id: true, name: true } },
        },
      },
    },
  });
  const labelsByAttribute = new Map<
    string,
    { name: string; labels: string[] }
  >();
  for (const { attributeValue } of links) {
    const entry = labelsByAttribute.get(attributeValue.attribute.id) ?? {
      name: attributeValue.attribute.name,
      labels: [],
    };
    entry.labels.push(attributeValue.label);
    labelsByAttribute.set(attributeValue.attribute.id, entry);
  }
  const several = [...labelsByAttribute.values()].filter(
    (entry) => entry.labels.length > 1,
  );
  if (several.length > 0) {
    // The screens show the first attribute; the message names them all
    throw new BadRequestException({
      ...apiError('attributeOneValue', {
        name: several[0].name,
        values: several[0].labels.join(', '),
      }),
      message: several
        .map(
          (entry) =>
            `"${entry.name}" takes one value per entity (given: ${entry.labels.join(', ')})`,
        )
        .join('; '),
    });
  }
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
  await refuseSeveralValues(tx, tenantId, entityId);
  await touchEntity(tx, tenantId, entityId);
}
