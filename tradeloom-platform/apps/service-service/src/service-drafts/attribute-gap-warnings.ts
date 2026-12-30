import { Prisma } from '@prisma/client';
import {
  ATTRIBUTE_PLACEHOLDER_PREFIX,
  placeholdersIn,
  draftMessage,
} from '@app/shared';
import type { PrismaService } from '@app/shared';
import type { CheckedServiceDraft } from './service-draft-checks';

/** The attribute keys a type or option draft's texts use ({attribute.<key>}) */
function attributeKeysIn(draft: CheckedServiceDraft): string[] {
  const { input } = draft;
  if (
    input.action !== 'updateServiceType' &&
    input.action !== 'updateServiceOption'
  ) {
    return [];
  }
  // Every drafted text (description, FAQ, SEO templates, custom text values) at once
  return placeholdersIn(JSON.stringify(input.changes))
    .filter((name) => name.startsWith(ATTRIBUTE_PLACEHOLDER_PREFIX))
    .map((name) => name.slice(ATTRIBUTE_PLACEHOLDER_PREFIX.length));
}

/**
 * Warns, on a service type or option draft whose texts use {attribute.<key>}, how many
 * of its repairs have a device without a value of that attribute (their text gets it
 * empty), and about a key the shop has no attribute for (always empty).
 */
export async function addAttributeGapWarnings(
  prisma: PrismaService,
  tenantId: string,
  checked: CheckedServiceDraft[],
): Promise<void> {
  const used = checked.flatMap((draft) =>
    attributeKeysIn(draft).map((key) => ({ draft, key })),
  );
  if (used.length === 0) return;
  const attributes = await prisma.entityAttribute.findMany({
    where: { tenantId, key: { in: [...new Set(used.map((u) => u.key))] } },
    select: { id: true, key: true, name: true },
  });
  const attributeByKey = new Map(attributes.map((row) => [row.key, row]));

  // Counted together, added in the order the texts name them
  const warnings = await Promise.all(
    used.map(({ draft, key }) =>
      gapWarning(prisma, tenantId, draft, key, attributeByKey.get(key)),
    ),
  );
  used.forEach(({ draft }, index) => {
    const warning = warnings[index];
    if (warning) draft.warnings.push(warning);
  });
}

async function gapWarning(
  prisma: PrismaService,
  tenantId: string,
  draft: CheckedServiceDraft,
  key: string,
  attribute: { id: string; name: string } | undefined,
): Promise<string | null> {
  if (!attribute) {
    return draftMessage('noSuchAttribute', {
      placeholder: `{attribute.${key}}`,
      key,
    });
  }
  const { input } = draft;
  const owner: Prisma.ServiceWhereInput =
    input.action === 'updateServiceType'
      ? { serviceTemplateId: input.serviceTemplateId }
      : input.action === 'updateServiceOption'
        ? { serviceOptionId: input.serviceOptionId }
        : {};
  const missing = await prisma.service.count({
    where: {
      tenantId,
      ...owner,
      entity: {
        attributeValues: {
          none: { tenantId, attributeValue: { attributeId: attribute.id } },
        },
      },
    },
  });
  if (missing === 0) return null;
  const ofType = input.action === 'updateServiceType';
  const values = { count: String(missing), attribute: attribute.name };
  if (missing === 1)
    return draftMessage(ofType ? 'gapOneOfType' : 'gapOneOfOption', values);
  return draftMessage(ofType ? 'gapManyOfType' : 'gapManyOfOption', values);
}
