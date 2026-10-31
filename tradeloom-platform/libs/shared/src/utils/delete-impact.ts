import { ConflictException } from '@nestjs/common';
import { describeDeleteImpact } from '@tradeloom/contracts';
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
      `${description}. Delete with cascade=true to confirm.`,
    );
  }
}

/**
 * A lookup (type, group, variant) that records still use is not deleted: its
 * database rule would quietly clear it on every one of them.
 */
export function refuseDeleteInUse(
  usedBy: number,
  lookup: string,
  [one, many]: [string, string],
): void {
  if (usedBy > 0) {
    throw new ConflictException(
      `This ${lookup} is used by ${usedBy} ${usedBy === 1 ? one : many}. Move them to another ${lookup} first.`,
    );
  }
}
