import { themeTemplates } from './theme-templates';

describe('themeTemplates', () => {
  it('reads metaobject and collection templates with their suffixes', () => {
    expect(
      themeTemplates([
        'templates/metaobject/entities.device.json',
        'templates/metaobject/entities.json',
        'templates/metaobject/category.trade-in.json',
        'templates/metaobject/repairs.liquid',
        'templates/collection.json',
        'templates/collection.repairs.json',
        'templates/product.json',
        'templates/customers/account.json',
        'templates/page.contact.json',
      ]),
    ).toEqual([
      {
        filename: 'templates/collection.json',
        targetType: 'collection',
        metaobjectType: null,
        suffix: null,
      },
      {
        filename: 'templates/collection.repairs.json',
        targetType: 'collection',
        metaobjectType: null,
        suffix: 'repairs',
      },
      {
        filename: 'templates/metaobject/category.trade-in.json',
        targetType: 'metaobject',
        metaobjectType: 'category',
        suffix: 'trade-in',
      },
      {
        filename: 'templates/metaobject/entities.device.json',
        targetType: 'metaobject',
        metaobjectType: 'entities',
        suffix: 'device',
      },
      {
        filename: 'templates/metaobject/entities.json',
        targetType: 'metaobject',
        metaobjectType: 'entities',
        suffix: null,
      },
      {
        filename: 'templates/metaobject/repairs.liquid',
        targetType: 'metaobject',
        metaobjectType: 'repairs',
        suffix: null,
      },
    ]);
  });
});
