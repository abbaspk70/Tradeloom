import { ConflictException } from '@nestjs/common';
import { apiError, describeDeleteImpact } from '@tradeloom/contracts';
import type { DeleteImpact } from '@tradeloom/contracts';

export const NO_DELETE_IMPACT: DeleteImpact = {
  entities: 0,
  nodes: 0,
  services: 0,
  unlinkedNodes: 0,
};

/**
 * A delete that takes other records with it (database cascades, unlinked nodes)
 * needs `cascade: true`, so it is never a surprise: 409 with what it would remove.
 */
export function confirmDelete(impact: DeleteImpact, cascade: boolean): void {
  const description = describeDeleteImpact(impact);
  if (description && !cascade) {
    throw new ConflictException(
      apiError('deleteNeedsCascade', { description, ...impact }),
    );
  }
}

/** The lookups a delete can find in use, and what uses them (their English names) */
const IN_USE_LOOKUPS = {
  nodeGroup: 'node group',
  nodeType: 'node type',
  entityType: 'entity type',
  entityVariant: 'entity variant',
  attribute: 'attribute',
  value: 'value',
  plan: 'plan',
} as const;
const IN_USE_BY = {
  node: ['node', 'nodes'],
  entity: ['entity', 'entities'],
  service: ['service', 'services'],
  tradeInPrice: ['trade-in price', 'trade-in prices'],
  shop: ['shop', 'shops'],
} as const;
export type InUseLookup = keyof typeof IN_USE_LOOKUPS;
export type InUseBy = keyof typeof IN_USE_BY;

/**
 * A lookup (type, group, variant) that records still use is not deleted: its
 * database rule would quietly clear it on every one of them.
 */
export function refuseDeleteInUse(
  usedBy: number,
  lookup: InUseLookup,
  by: InUseBy,
): void {
  if (usedBy > 0) {
    const [one, many] = IN_USE_BY[by];
    throw new ConflictException({
      ...apiError('deleteInUse', { lookup, count: usedBy, by }),
      message: `This ${IN_USE_LOOKUPS[lookup]} is used by ${usedBy} ${usedBy === 1 ? one : many}. Move them to another ${IN_USE_LOOKUPS[lookup]} first.`,
    });
  }
}
