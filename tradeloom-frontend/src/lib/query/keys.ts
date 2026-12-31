/** A query key in the shop's own space (foundation 8): ['tenant', tenantId, ...parts] */
export function tenantKey(tenantId: string, ...parts: readonly unknown[]): readonly unknown[] {
  return ['tenant', tenantId, ...parts];
}
