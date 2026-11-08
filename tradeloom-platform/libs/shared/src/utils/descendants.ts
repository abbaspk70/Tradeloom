/**
 * Ids of every descendant of `rootId` in a parentId tree, one level per lookup.
 * `childrenOf` is the caller's own tenant-scoped query for the direct children of
 * some parents. Each id is returned once, so a parent cycle in the data cannot loop.
 */
export async function descendantIds(
  rootId: string,
  childrenOf: (parentIds: string[]) => Promise<string[]>,
): Promise<string[]> {
  const found = new Set<string>([rootId]);
  let parents = [rootId];
  while (parents.length > 0) {
    parents = (await childrenOf(parents)).filter((id) => !found.has(id));
    parents.forEach((id) => found.add(id));
  }
  found.delete(rootId);
  return [...found];
}

/**
 * Whether making `parentId` the parent of `id` would put `id` under itself: true when
 * `parentId` is `id` or one of its descendants. Walks up from `parentId` with the
 * caller's own tenant-scoped `parentOf`; a cycle already in the data ends the walk.
 */
export async function wouldCreateParentCycle(
  id: string,
  parentId: string | null | undefined,
  parentOf: (id: string) => Promise<string | null> | string | null,
): Promise<boolean> {
  const seen = new Set<string>();
  let current = parentId ?? null;
  while (current && !seen.has(current)) {
    if (current === id) return true;
    seen.add(current);
    current = await parentOf(current);
  }
  return false;
}
