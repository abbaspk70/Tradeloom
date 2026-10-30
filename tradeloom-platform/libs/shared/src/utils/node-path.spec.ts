import { nodePathSlugs, PathNode } from './node-path';

const tree: Record<string, PathNode> = {
  massage: { slug: 'massage', parentId: 'wellness' },
  wellness: { slug: 'wellness', parentId: 'services' },
  services: { slug: 'services', parentId: null },
  a: { slug: 'a', parentId: 'b' },
  b: { slug: 'b', parentId: 'a' },
  orphan: { slug: 'orphan', parentId: 'missing' },
};
const find = (id: string) => Promise.resolve(tree[id] ?? null);

describe('nodePathSlugs', () => {
  it('returns slugs from the root down to the node', async () => {
    expect(await nodePathSlugs('massage', find)).toEqual([
      'services',
      'wellness',
      'massage',
    ]);
  });

  it('stops at a missing ancestor', async () => {
    expect(await nodePathSlugs('orphan', find)).toEqual(['orphan']);
  });

  it('stops on a parent cycle instead of looping forever', async () => {
    expect(await nodePathSlugs('a', find)).toEqual(['b', 'a']);
  });
});
