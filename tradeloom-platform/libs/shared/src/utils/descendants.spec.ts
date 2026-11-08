import { descendantIds, wouldCreateParentCycle } from './descendants';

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

describe('wouldCreateParentCycle', () => {
  // root ← a ← a1 ← a1x; b has no parent
  const parents: Record<string, string | null> = {
    root: null,
    a: 'root',
    a1: 'a',
    a1x: 'a1',
    b: null,
    loop1: 'loop2',
    loop2: 'loop1',
  };
  const parentOf = (id: string) => parents[id] ?? null;

  it('refuses the node itself and each of its descendants as parent', async () => {
    await expect(wouldCreateParentCycle('a', 'a', parentOf)).resolves.toBe(
      true,
    );
    await expect(wouldCreateParentCycle('a', 'a1x', parentOf)).resolves.toBe(
      true,
    );
  });

  it('allows any other parent, or none', async () => {
    await expect(wouldCreateParentCycle('a1', 'b', parentOf)).resolves.toBe(
      false,
    );
    await expect(wouldCreateParentCycle('a1', 'root', parentOf)).resolves.toBe(
      false,
    );
    await expect(wouldCreateParentCycle('a', null, parentOf)).resolves.toBe(
      false,
    );
  });

  it('ends on a cycle already in the data', async () => {
    await expect(wouldCreateParentCycle('a', 'loop1', parentOf)).resolves.toBe(
      false,
    );
  });
});
