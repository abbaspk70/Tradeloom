// Helpers for the entity and node trees (any node with an id and optional children)
interface TreeItem<T> {
  id: string;
  children?: T[] | null;
}

/** Every node of the tree, parents before their children. */
export function flattenTree<T extends TreeItem<T>>(nodes: T[]): T[] {
  return nodes.flatMap((node) => [node, ...flattenTree(node.children ?? [])]);
}

/** The node with this id anywhere in the tree, or null. */
export function findInTree<T extends TreeItem<T>>(id: string, nodes: T[]): T | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findInTree(id, node.children ?? []);
    if (found) return found;
  }
  return null;
}

/** Ids of all descendants of a node (not the node itself). */
export function descendantIds<T extends TreeItem<T>>(node: T): string[] {
  return flattenTree(node.children ?? []).map((child) => child.id);
}
