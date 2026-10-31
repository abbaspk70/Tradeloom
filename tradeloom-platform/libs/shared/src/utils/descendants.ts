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
