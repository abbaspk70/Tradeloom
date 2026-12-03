import { countMenuItems, diffMenus, type MenuItemLike } from './menu-diff';

const item = (
  title: string,
  resourceId: string,
  items: MenuItemLike[] = [],
): MenuItemLike => ({ title, type: 'METAOBJECT', resourceId, items });

describe('diffMenus', () => {
  const current = [
    item('Apple', 'a', [item('iPhone 15', 'i15'), item('iPhone 14', 'i14')]),
    item('Samsung', 's', [item('Galaxy S24', 'g24')]),
    { title: 'Kontakt', type: 'HTTP', url: 'https://shop/kontakt' },
  ];

  it('finds nothing when the menus are the same', () => {
    expect(diffMenus(current, current)).toEqual({
      added: [],
      removed: [],
      moved: [],
      renamed: [],
      reordered: [],
    });
  });

  it('lists added and removed items by path, links not made by Tradeloom included', () => {
    const next = [
      item('Apple', 'a', [
        item('iPhone 16', 'i16'),
        item('iPhone 15', 'i15'),
        item('iPhone 14', 'i14'),
      ]),
      item('Samsung', 's', [item('Galaxy S24', 'g24')]),
    ];
    const diff = diffMenus(current, next);
    expect(diff.added).toEqual([['Apple', 'iPhone 16']]);
    expect(diff.removed).toEqual([['Kontakt']]);
    expect(diff.reordered).toEqual([]);
  });

  it('matches items by what they open: renames and moves', () => {
    const next = [
      item('Apple', 'a', [item('iPhone 15', 'i15')]),
      item('Samsung', 's', [
        item('Galaxy S24', 'g24'),
        item('iPhone 14 (old)', 'i14'),
      ]),
      { title: 'Kontakt', type: 'HTTP', url: 'https://shop/kontakt' },
    ];
    const diff = diffMenus(current, next);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.moved).toEqual([
      { from: ['Apple', 'iPhone 14'], to: ['Samsung', 'iPhone 14 (old)'] },
    ]);
    expect(diff.renamed).toEqual([
      { path: ['Apple', 'iPhone 14'], title: 'iPhone 14 (old)' },
    ]);
  });

  it('names the parents whose kept items change order ([] is the top level)', () => {
    const next = [
      item('Samsung', 's', [item('Galaxy S24', 'g24')]),
      item('Apple', 'a', [item('iPhone 14', 'i14'), item('iPhone 15', 'i15')]),
      { title: 'Kontakt', type: 'HTTP', url: 'https://shop/kontakt' },
    ];
    expect(diffMenus(current, next).reordered).toEqual([[], ['Apple']]);
  });

  it('keeps a page listed twice as two items', () => {
    const twice = [item('Apple', 'a'), item('Apple', 'a')];
    expect(diffMenus(twice, [item('Apple', 'a')]).removed).toEqual([['Apple']]);
  });
});

describe('countMenuItems', () => {
  it('counts nested items', () => {
    expect(
      countMenuItems([
        item('A', 'a', [item('B', 'b', [item('C', 'c')])]),
        item('D', 'd'),
      ]),
    ).toBe(4);
  });
});
