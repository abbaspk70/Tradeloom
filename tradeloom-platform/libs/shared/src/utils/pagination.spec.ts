import { pageArgs, toPage } from './pagination';

describe('pagination helpers', () => {
  it('turns a page into skip/take', () => {
    expect(pageArgs({ page: 1, limit: 50 })).toEqual({ skip: 0, take: 50 });
    expect(pageArgs({ page: 3, limit: 20 })).toEqual({ skip: 40, take: 20 });
  });

  it('reports totals and rounds the page count up', () => {
    expect(toPage(['a'], 101, { page: 3, limit: 50 }).meta).toEqual({
      total: 101,
      page: 3,
      limit: 50,
      totalPages: 3,
    });
    expect(toPage([], 0, { page: 1, limit: 50 }).meta.totalPages).toBe(0);
  });
});
