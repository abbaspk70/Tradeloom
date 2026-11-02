import { Prisma } from '@prisma/client';
import { refuseDeleteInUse } from '@app/shared';

/**
 * Refuses removing variant links of an entity that its services use: a service's
 * entity variant must be one of its entity's own (docs/design/service-model.md, G5).
 * `removed` matches the variants the write takes away from the entity.
 */
export async function refuseUnlinkInUse(
  db: Prisma.TransactionClient,
  tenantId: string,
  entityId: string,
  removed: Prisma.StringNullableFilter<'Service'>,
): Promise<void> {
  refuseDeleteInUse(
    await db.service.count({
      where: { tenantId, entityId, entityVariantId: removed },
    }),
    'entity variant',
    ['service', 'services'],
  );
}
