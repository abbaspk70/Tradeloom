import { draftView, sameFields } from './chat-draft-diff';

const screen = {
  name: 'Skärmbyte',
  category: 'Skärm',
  price: 1500,
  priceIsFrom: false,
  priceTo: null,
  duration: null,
  description: null,
  link: null,
  bookingLink: null,
};

describe('draftView', () => {
  it('shows a new service’s fields that have a value', () => {
    const view = draftView(
      {
        action: 'createService',
        service: { name: 'Batteribyte', price: 695, priceIsFrom: undefined },
      },
      null,
      false,
    );
    expect(view).toEqual({
      kind: 'service',
      name: 'Batteribyte',
      fields: [
        { field: 'name', before: null, after: 'Batteribyte' },
        { field: 'price', before: null, after: 695 },
      ],
      changedSince: false,
    });
  });

  it('shows what a removal takes away', () => {
    const view = draftView(
      { action: 'deleteService', serviceId: 's1' },
      screen,
      true,
    );
    expect(view.name).toBe('Skärmbyte');
    expect(view.fields).toEqual([
      { field: 'name', before: 'Skärmbyte', after: null },
      { field: 'category', before: 'Skärm', after: null },
      { field: 'price', before: 1500, after: null },
    ]);
    expect(view.changedSince).toBe(true);
  });

  it('shows only what a change changes, a "from" price included', () => {
    const view = draftView(
      {
        action: 'updateService',
        serviceId: 's1',
        service: {
          name: 'Skärmbyte',
          category: 'Skärm',
          price: 1500,
          priceIsFrom: true,
        },
      },
      screen,
      false,
    );
    expect(view.fields).toEqual([
      { field: 'priceIsFrom', before: false, after: true },
    ]);
  });
});

describe('sameFields', () => {
  it('tells a changed or removed record', () => {
    expect(sameFields(screen, { ...screen })).toBe(true);
    expect(sameFields(screen, { ...screen, price: 1400 })).toBe(false);
    expect(sameFields(screen, null)).toBe(false);
    expect(sameFields(null, null)).toBe(true);
  });
});
