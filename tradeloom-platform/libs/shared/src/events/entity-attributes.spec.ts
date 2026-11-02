import { toEntityAttributes } from './entity-attributes';

const link = (key: string, label: string, position: number) => ({
  attributeValue: { label, position, attribute: { key } },
});

describe('toEntityAttributes', () => {
  it('groups labels by attribute key', () => {
    expect(
      toEntityAttributes([
        link('storage', '128 GB', 0),
        link('color', 'Black', 1),
        link('color', 'Blue', 0),
      ]),
    ).toEqual({ color: ['Black', 'Blue'], storage: ['128 GB'] });
  });

  it('orders keys by name and labels by position desc, whatever the link order', () => {
    const attributes = toEntityAttributes([
      link('color', 'Blue', 0),
      link('storage', '256 GB', 1),
      link('color', 'Black', 1),
      link('storage', '128 GB', 0),
    ]);
    expect(JSON.stringify(attributes)).toBe(
      JSON.stringify({
        color: ['Black', 'Blue'],
        storage: ['256 GB', '128 GB'],
      }),
    );
  });

  it('is empty for a device without attributes', () => {
    expect(toEntityAttributes([])).toEqual({});
  });
});
