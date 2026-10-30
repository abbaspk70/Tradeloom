export interface PathNode {
  slug: string;
  parentId: string | null;
}

/**
 * Slugs from the root down to `nodeId` (e.g. ["services", "wellness",
 * "massage"]), following parentId links through `findNode`. Stops at a missing
 * node, and at a repeated id so a parent cycle in the data cannot loop forever.
 */
export async function nodePathSlugs(
  nodeId: string,
  findNode: (id: string) => Promise<PathNode | null>,
): Promise<string[]> {
  const slugs: string[] = [];
  const seen = new Set<string>();
  let currentId: string | null = nodeId;

  while (currentId && !seen.has(currentId)) {
    seen.add(currentId);
    const node: PathNode | null = await findNode(currentId);
    if (!node) break;
    slugs.unshift(node.slug);
    currentId = node.parentId;
  }

  return slugs;
}
