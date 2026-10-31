import { describeDeleteImpact, type DeleteImpact } from '@tradeloom/contracts';

/**
 * Asks before deleting, naming what the delete takes with it (child records,
 * services, unlinked nodes). Returns null when cancelled, otherwise whether the
 * delete must be sent with cascade.
 */
export function confirmDeleteWithImpact(name: string, impact: DeleteImpact): { cascade: boolean } | null {
  const also = describeDeleteImpact(impact);
  const message = also ? `Delete "${name}"?\n\n${also}.` : `Delete "${name}"?`;
  return confirm(message) ? { cascade: also !== null } : null;
}
