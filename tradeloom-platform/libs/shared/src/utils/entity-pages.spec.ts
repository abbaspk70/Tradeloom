import { toEntityPages } from './entity-pages';

const row = (id: string, type: string | null, group: string | null) => ({
  id,
  name: id,
  slug: id,
  title: null,
  nodeType: type ? { key: type } : null,
  nodeGroup: group ? { name: group } : null,
});

describe('toEntityPages', () => {
  it('lists the pages per type in the given order, without the sending page and untyped ones', () => {
    const pages = toEntityPages(
      [
        row('laga-iphone-15', 'service', 'Reparation'),
        row('iphone-15-skal', 'product', 'Tillbehör'),
        row('iphone-15-reservdelar', 'product', 'Reservdelar'),
        row('loose', null, null),
      ],
      'laga-iphone-15',
    );
    expect(Object.keys(pages)).toEqual(['product']);
    expect(
      pages.product.map((page) => [page.id, page.nodeGroup?.name]),
    ).toEqual([
      ['iphone-15-skal', 'Tillbehör'],
      ['iphone-15-reservdelar', 'Reservdelar'],
    ]);
  });
});
