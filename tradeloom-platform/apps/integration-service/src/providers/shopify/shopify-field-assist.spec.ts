import { onlyResourceType, shopifyFieldAssist } from './shopify-field-assist';

describe('shopifyFieldAssist', () => {
  it('suggests the transformer each store type needs', () => {
    expect(shopifyFieldAssist('single_line_text_field')).toEqual({
      transformers: ['string', 'template', 'price'],
      suggestion: { transformer: 'string' },
    });
    expect(shopifyFieldAssist('multi_line_text_field').suggestion).toEqual({
      transformer: 'multi_line_text',
    });
    expect(shopifyFieldAssist('rich_text_field').suggestion).toEqual({
      transformer: 'richtext',
    });
    expect(shopifyFieldAssist('number_decimal').suggestion).toEqual({
      transformer: 'number',
    });
    expect(shopifyFieldAssist('money')).toEqual({
      transformers: ['money'],
      suggestion: { transformer: 'money' },
    });
    expect(shopifyFieldAssist('json').suggestion).toEqual({
      transformer: 'json',
    });
    expect(shopifyFieldAssist('file_reference').suggestion).toEqual({
      transformer: 'shopify_image_gid',
    });
  });

  it('a list type fits like its item type', () => {
    expect(shopifyFieldAssist('list.file_reference').suggestion).toEqual({
      transformer: 'shopify_image_gid',
    });
  });

  it('a collection reference is a node collection', () => {
    expect(shopifyFieldAssist('list.collection_reference')).toEqual({
      transformers: ['shopify_reference_gid'],
      suggestion: {
        transformer: 'shopify_reference_gid',
        config: { resourceType: 'node', targetType: 'collection' },
      },
    });
  });

  it('a metaobject or product reference is suggested only when one resource type syncs there', () => {
    expect(
      shopifyFieldAssist('list.metaobject_reference', { metaobject: 'service' })
        .suggestion,
    ).toEqual({
      transformer: 'shopify_reference_gid',
      config: { resourceType: 'service', targetType: 'metaobject' },
    });
    expect(
      shopifyFieldAssist('metaobject_reference', { metaobject: null }),
    ).toEqual({
      transformers: ['shopify_reference_gid'],
      suggestion: undefined,
    });
    expect(
      shopifyFieldAssist('product_reference', { product: 'entity' }).suggestion
        ?.config,
    ).toEqual({
      resourceType: 'entity',
      targetType: 'product',
    });
  });

  it('an unknown type is not narrowed', () => {
    expect(shopifyFieldAssist('rating')).toEqual({});
  });
});

describe('onlyResourceType', () => {
  it('is the one type among the sets, else null', () => {
    expect(
      onlyResourceType([{ resourceType: 'node' }, { resourceType: 'node' }]),
    ).toBe('node');
    expect(
      onlyResourceType([{ resourceType: 'node' }, { resourceType: 'entity' }]),
    ).toBeNull();
    expect(onlyResourceType([])).toBeNull();
  });
});
