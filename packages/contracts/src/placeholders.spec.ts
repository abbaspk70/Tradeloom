import { fillPlaceholders, placeholdersIn } from './placeholders';

describe('fillPlaceholders', () => {
  const values = {
    entity_name: 'iPhone 15',
    variant_name: 'Original',
    price: '1 299',
  };

  it('fills every known placeholder, as often as it appears', () => {
    expect(
      fillPlaceholders(
        '{variant_name} skärm för {entity_name} – {price} kr. Laga din {entity_name}!',
        values,
      ),
    ).toBe('Original skärm för iPhone 15 – 1 299 kr. Laga din iPhone 15!');
  });

  it('leaves a placeholder without a value as written', () => {
    expect(fillPlaceholders('{entity_name} {shop_name}', values)).toBe(
      'iPhone 15 {shop_name}',
    );
  });

  it('escapes values in HTML, and asks the fallback for unknown names', () => {
    expect(
      fillPlaceholders(
        '<p>{entity_name} {entity.slug}</p>',
        { entity_name: 'A & <B>' },
        {
          html: true,
          fallback: (name) => (name === 'entity.slug' ? 'a-b' : undefined),
        },
      ),
    ).toBe('<p>A &amp; &lt;B&gt; a-b</p>');
  });
});

describe('placeholdersIn', () => {
  it('lists each placeholder once', () => {
    expect(placeholdersIn('{a} och {b_c} och {a}')).toEqual(['a', 'b_c']);
  });
});
