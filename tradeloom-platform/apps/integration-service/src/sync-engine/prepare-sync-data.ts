import { compareServicesForSync } from '@app/shared';
import type { NodeSyncEvent, OrderedService } from '@app/shared';

export interface PreparedSyncData {
  data: Record<string, unknown>;
  /** Node data only: whether the entity's services stay in it */
  services?: 'included' | 'excluded';
}

/**
 * A record's data as one mapping set syncs it. Node data carries the entity's services
 * only for the node types in the set's nodeTypeFilter (all types when it is empty),
 * sorted by service type position, then option position (descending). Other resource
 * types are sent as they are. Used by the sync and by the mapping preview.
 */
export function prepareSyncData(
  resourceType: string,
  data: Record<string, unknown>,
  nodeTypeFilter: string[],
): PreparedSyncData {
  if (resourceType !== 'node') return { data };

  const nodeTypeKey = (data as NodeSyncEvent['data'])?.nodeType?.key;
  // Deep clone: the event data is shared by every mapping set of the job
  const prepared = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
  const entity =
    prepared.entity && typeof prepared.entity === 'object'
      ? (prepared.entity as Record<string, unknown>)
      : null;

  const includesServices =
    nodeTypeFilter.length === 0 ||
    (!!nodeTypeKey && nodeTypeFilter.includes(nodeTypeKey));
  if (!includesServices) {
    if (entity) delete entity.services;
    return { data: prepared, services: 'excluded' };
  }

  if (entity && Array.isArray(entity.services)) {
    (entity.services as OrderedService[]).sort(compareServicesForSync);
  }
  return { data: prepared, services: 'included' };
}
