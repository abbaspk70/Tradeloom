import type { Prisma } from '@prisma/client';

/**
 * A device's attribute values as sync data sends them: labels per attribute key
 * (`{ color: ['Black', 'Blue'], storage: ['128 GB'] }`). Keys are sorted so the map
 * compares equal however the attributes are ordered; labels keep the attribute's
 * value order (position desc, like the attribute screens).
 */
export type EntityAttributes = Record<string, string[]>;

// Include as `attributeValues: entityAttributesArgs` on an entity read
export const entityAttributesArgs = {
  select: {
    attributeValue: {
      select: {
        label: true,
        position: true,
        attribute: { select: { key: true } },
      },
    },
  },
} satisfies Prisma.Entity$attributeValuesArgs;

export type EntityAttributeLink = Prisma.EntityAttributeValueGetPayload<
  typeof entityAttributesArgs
>;

export function toEntityAttributes(
  links: EntityAttributeLink[],
): EntityAttributes {
  const sorted = [...links].sort(
    (a, b) =>
      a.attributeValue.attribute.key.localeCompare(
        b.attributeValue.attribute.key,
      ) ||
      b.attributeValue.position - a.attributeValue.position ||
      a.attributeValue.label.localeCompare(b.attributeValue.label),
  );
  const attributes: EntityAttributes = {};
  for (const { attributeValue } of sorted) {
    (attributes[attributeValue.attribute.key] ??= []).push(
      attributeValue.label,
    );
  }
  return attributes;
}
