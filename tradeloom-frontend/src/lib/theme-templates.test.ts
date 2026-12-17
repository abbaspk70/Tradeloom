import { describe, expect, it } from 'vitest';
import type { ThemeTemplates } from '@tradeloom/contracts';
import { suffixInTheme, templatesForConfig } from './theme-templates';

const theme: ThemeTemplates = {
  themeName: 'Dawn',
  templates: [
    { filename: 'templates/collection.repairs.json', targetType: 'collection', metaobjectType: null, suffix: 'repairs' },
    { filename: 'templates/metaobject/category.trade-in.json', targetType: 'metaobject', metaobjectType: 'category', suffix: 'trade-in' },
    { filename: 'templates/metaobject/entities.device.json', targetType: 'metaobject', metaobjectType: 'entities', suffix: 'device' },
    { filename: 'templates/metaobject/entities.json', targetType: 'metaobject', metaobjectType: 'entities', suffix: null },
  ],
  metaobjectTypes: [
    { resourceType: 'entity', metaobjectType: 'entities' },
    { resourceType: 'node', metaobjectType: 'category' },
  ],
  unavailableReason: null,
};

describe('templatesForConfig', () => {
  it("offers the templates of the metaobject type the resource type syncs to", () => {
    expect(templatesForConfig(theme, 'entity', 'metaobject').map((t) => t.suffix)).toEqual(['device', null]);
    expect(templatesForConfig(theme, 'node', 'metaobject').map((t) => t.suffix)).toEqual(['trade-in']);
  });

  it('offers the collection templates for a collection, none for other targets or unmapped types', () => {
    expect(templatesForConfig(theme, 'node', 'collection').map((t) => t.suffix)).toEqual(['repairs']);
    expect(templatesForConfig(theme, 'service', 'metaobject')).toEqual([]);
    expect(templatesForConfig(theme, 'entity', 'product')).toEqual([]);
  });
});

describe('suffixInTheme', () => {
  const config = (templateSuffix: string | null, resourceType = 'entity') => ({
    resourceType,
    targetType: 'metaobject',
    templateSuffix,
  });

  it('tells whether the theme has the named template', () => {
    expect(suffixInTheme(theme, config('device'))).toBe(true);
    expect(suffixInTheme(theme, config('phone'))).toBe(false);
    expect(suffixInTheme(theme, config(null))).toBe(true);
  });

  it('cannot tell without the theme or for a type with no known metaobject type', () => {
    expect(suffixInTheme(null, config('device'))).toBeNull();
    expect(suffixInTheme({ ...theme, unavailableReason: 'no read_themes' }, config('device'))).toBeNull();
    expect(suffixInTheme(theme, config('repairs', 'service'))).toBeNull();
  });
});
