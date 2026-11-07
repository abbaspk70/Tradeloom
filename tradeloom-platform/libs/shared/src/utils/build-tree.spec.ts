import { buildTree } from './build-tree';

const row = (id: string, parentId: string | null = null) => ({ id, parentId });

describe('buildTree', () => {
  const rows = [
    row('b'),
    row('a'),
    row('a2', 'a'),
    row('a1', 'a'),
    row('x', 'a1'),
  ];

  it('nests children under their parents in the rows’ order', () => {
    expect(buildTree(rows)).toEqual([
      { id: 'b', parentId: null, children: [] },
      {
        id: 'a',
        parentId: null,
        children: [
          { id: 'a2', parentId: 'a', children: [] },
          {
            id: 'a1',
            parentId: 'a',
            children: [{ id: 'x', parentId: 'a1', children: [] }],
          },
        ],
      },
    ]);
  });

  it('returns one subtree for a root id', () => {
    const [subtree] = buildTree(rows, 'a1');
    expect(subtree.id).toBe('a1');
    expect(subtree.children.map((child) => child.id)).toEqual(['x']);
    expect(buildTree(rows, 'missing')).toEqual([]);
  });

  it('leaves out a row whose parent is missing', () => {
    expect(buildTree([row('a'), row('orphan', 'gone')])).toEqual([
      { id: 'a', parentId: null, children: [] },
    ]);
  });

  it('keeps the row’s other columns', () => {
    expect(buildTree([{ ...row('a'), name: 'A' }])[0].name).toBe('A');
  });
});
