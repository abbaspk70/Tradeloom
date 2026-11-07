export type TreeNode<T> = T & { children: TreeNode<T>[] };

/**
 * A parentId list as a tree, children in the rows' order. Returns the roots, or with
 * `rootId` only that row's subtree ([] when it is not among the rows). A row whose
 * parent is not among the rows is left out, like before: it has no place in the tree.
 */
export function buildTree<T extends { id: string; parentId: string | null }>(
  rows: T[],
  rootId?: string,
): TreeNode<T>[] {
  const byId = new Map<string, TreeNode<T>>(
    rows.map((row) => [row.id, { ...row, children: [] }]),
  );
  const roots: TreeNode<T>[] = [];
  for (const row of rows) {
    const item = byId.get(row.id)!;
    if (!row.parentId) roots.push(item);
    else byId.get(row.parentId)?.children.push(item);
  }
  if (rootId) {
    const root = byId.get(rootId);
    return root ? [root] : [];
  }
  return roots;
}
