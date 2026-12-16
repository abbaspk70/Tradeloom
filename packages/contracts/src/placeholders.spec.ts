import {
  DEFAULT_SERVICE_NAME_PATTERN,
  attributePlaceholderValues,
  fillPlaceholders,
  placeholdersIn,
  serviceName,
  unknownRepairPlaceholders,
} from './placeholders';
import { ServiceNamePatternSchema } from './service.contracts';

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

describe('serviceName', () => {
  const values = {
    entity_name: 'iPhone 15',
    template_name: 'Skärmbyte',
    variant_name: 'Original',
  };

  it('names like generation always has, without double spaces for empty parts', () => {
    expect(serviceName(null, values)).toBe('iPhone 15 Skärmbyte Original');
    expect(
      serviceName(DEFAULT_SERVICE_NAME_PATTERN, {
        ...values,
        entity_variant_name: 'Pro',
      }),
    ).toBe('iPhone 15 Pro Skärmbyte Original');
    // No variant, an unnamed option
    expect(serviceName(undefined, { ...values, variant_name: undefined })).toBe(
      'iPhone 15 Skärmbyte',
    );
  });

  it("follows a type's own pattern", () => {
    expect(
      serviceName('{template_name} {entity_name} ({variant_name})', values),
    ).toBe('Skärmbyte iPhone 15 (Original)');
  });
});

describe('ServiceNamePatternSchema', () => {
  const ok = (pattern: string) =>
    ServiceNamePatternSchema.safeParse(pattern).success;

  it('needs the device and only the name placeholders', () => {
    expect(ok('{entity_name} {template_name}')).toBe(true);
    expect(ok('{template_name} {variant_name}')).toBe(false);
    expect(ok('{entity_name} {price} kr')).toBe(false);
  });
});

describe('attribute placeholders', () => {
  it('gives each attribute its labels, comma-joined', () => {
    expect(
      attributePlaceholderValues({
        model_number: ['A2403', 'A2172'],
        color: [],
      }),
    ).toEqual({
      'attribute.model_number': 'A2403, A2172',
      'attribute.color': '',
    });
    expect(attributePlaceholderValues(undefined)).toEqual({});
  });

  it('names the placeholders that are neither repair placeholders nor the shop’s attributes', () => {
    expect(
      unknownRepairPlaceholders(
        '{entity_name} {attribute.screen_type} {attribute.screen} {entity_nam}',
        ['screen_type', 'color'],
      ),
    ).toEqual(['attribute.screen', 'entity_nam']);
  });
});
