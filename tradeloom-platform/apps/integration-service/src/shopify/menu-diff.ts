import type { MenuSyncPreview } from '@app/shared';

/** A menu item as Shopify returns it or as a sync would send it. */
export interface MenuItemLike {
  title: string;
  type: string;
  resourceId?: string | null;
  url?: string | null;
  items?: MenuItemLike[];
}

type MenuDiff = Pick<
  MenuSyncPreview,
  'added' | 'removed' | 'moved' | 'renamed' | 'reordered'
>;

interface FlatItem {
  key: string;
  parentKey: string;
  path: string[];
  title: string;
}

const TOP = '';

/**
 * What replacing the `current` menu items with `next` changes. Items are matched by
 * what they open (resource id, else type and address), so a renamed item is a rename
 * and an item under another parent is a move; paths are titles from the top.
 */
export function diffMenus(
  current: MenuItemLike[],
  next: MenuItemLike[],
): MenuDiff {
  const before = flatten(current);
  const after = flatten(next);

  const added = [...after.values()]
    .filter((item) => !before.has(item.key))
    .map((item) => item.path);
  const removed = [...before.values()]
    .filter((item) => !after.has(item.key))
    .map((item) => item.path);

  const moved: MenuDiff['moved'] = [];
  const renamed: MenuDiff['renamed'] = [];
  for (const item of after.values()) {
    const old = before.get(item.key);
    if (!old) continue;
    if (old.parentKey !== item.parentKey) {
      moved.push({ from: old.path, to: item.path });
    }
    if (old.title !== item.title) {
      renamed.push({ path: old.path, title: item.title });
    }
  }

  return {
    added,
    removed,
    moved,
    renamed,
    reordered: reordered(before, after),
  };
}

/** Number of items, nested ones included. */
export function countMenuItems(items: MenuItemLike[]): number {
  return items.reduce(
    (sum, item) => sum + 1 + countMenuItems(item.items ?? []),
    0,
  );
}

/** Parents whose items kept in both menus are in another order. */
function reordered(
  before: Map<string, FlatItem>,
  after: Map<string, FlatItem>,
): string[][] {
  const childrenOf = (items: Map<string, FlatItem>) => {
    const children = new Map<string, string[]>();
    for (const item of items.values()) {
      const list = children.get(item.parentKey) ?? [];
      list.push(item.key);
      children.set(item.parentKey, list);
    }
    return children;
  };
  const oldChildren = childrenOf(before);
  const result: string[][] = [];
  for (const [parentKey, keys] of childrenOf(after)) {
    if (parentKey !== TOP && !before.has(parentKey)) continue;
    const kept = new Set(oldChildren.get(parentKey) ?? []);
    const newOrder = keys.filter((key) => kept.has(key));
    const inNew = new Set(newOrder);
    const oldOrder = (oldChildren.get(parentKey) ?? []).filter((key) =>
      inNew.has(key),
    );
    if (newOrder.some((key, index) => key !== oldOrder[index])) {
      result.push(parentKey === TOP ? [] : after.get(parentKey)!.path);
    }
  }
  return result;
}

/** Every item by key, in menu order (a Map keeps insertion order). */
function flatten(items: MenuItemLike[]): Map<string, FlatItem> {
  const flat = new Map<string, FlatItem>();
  const seen = new Map<string, number>();
  const visit = (level: MenuItemLike[], parentKey: string, path: string[]) => {
    for (const item of level) {
      const base = item.resourceId ?? `${item.type}:${item.url ?? item.title}`;
      // The same page twice in a menu: the second is its own item
      const occurrence = seen.get(base) ?? 0;
      seen.set(base, occurrence + 1);
      const key = occurrence === 0 ? base : `${base}#${occurrence}`;
      const itemPath = [...path, item.title];
      flat.set(key, { key, parentKey, path: itemPath, title: item.title });
      visit(item.items ?? [], key, itemPath);
    }
  };
  visit(items, TOP, []);
  return flat;
}
