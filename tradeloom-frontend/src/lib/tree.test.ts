import { describe, expect, it } from 'vitest';
import { descendantIds, findInTree, flattenTree } from './tree';

interface Item {
  id: string;
  children?: Item[] | null;
}
const tree: Item[] = [
  { id: 'a', children: [{ id: 'a1', children: [{ id: 'a1x' }] }, { id: 'a2', children: null }] },
  { id: 'b' },
];

describe('tree helpers', () => {
  it('flattens parents before their children', () => {
    expect(flattenTree(tree).map((item) => item.id)).toEqual(['a', 'a1', 'a1x', 'a2', 'b']);
  });

  it('finds a node at any depth, or null', () => {
    expect(findInTree('a1x', tree)?.id).toBe('a1x');
    expect(findInTree('missing', tree)).toBeNull();
  });

  it('lists the descendants of a node without the node', () => {
    expect(descendantIds(tree[0])).toEqual(['a1', 'a1x', 'a2']);
    expect(descendantIds(tree[1])).toEqual([]);
  });
});
