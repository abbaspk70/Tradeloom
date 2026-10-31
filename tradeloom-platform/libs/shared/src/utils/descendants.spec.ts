import { descendantIds } from './descendants';

describe('descendantIds', () => {
  const tree: Record<string, string[]> = {
    root: ['a', 'b'],
    a: ['a1', 'a2'],
    a1: ['root'], // a cycle back to the root
    b: [],
  };
  const childrenOf = jest.fn((parents: string[]) =>
    Promise.resolve(parents.flatMap((id) => tree[id] ?? [])),
  );

  it('returns every descendant once, one lookup per level, cycle-safe', async () => {
    await expect(descendantIds('root', childrenOf)).resolves.toEqual([
      'a',
      'b',
      'a1',
      'a2',
    ]);
    expect(childrenOf).toHaveBeenCalledTimes(3);
  });

  it('returns nothing for a leaf', async () => {
    await expect(descendantIds('b', childrenOf)).resolves.toEqual([]);
  });
});
