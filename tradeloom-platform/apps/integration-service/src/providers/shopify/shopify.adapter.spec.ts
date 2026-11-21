import { Logger } from '@nestjs/common';
import { isPendingReference, ShopifyAdapter } from './shopify.adapter';
import { ShopifyCredentials } from './shopify-api.service';
import { CollectionRuleResolverService } from '../../collection-rules/collection-rule-resolver.service';
import { SyncResourceService } from '../../sync-resources/sync-resource.service';
import { ShopifyTransientError } from './shopify-errors';

// jsdom pulls in ESM-only dependencies Jest cannot load; rich text isn't covered here.
jest.mock('./html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const transform = (
  adapter: ShopifyAdapter,
  sourceData: Record<string, unknown>,
  internalField: string,
  transformer: string,
  config?: Record<string, unknown>,
) =>
  adapter.transformField({
    sourceData,
    fieldMapping: { internalField, externalField: 'out', transformer, config },
  });

describe('ShopifyAdapter', () => {
  describe('transformField (sync transformers)', () => {
    const adapter = new ShopifyAdapter();

    it('reads nested paths and iterates arrays with []', () => {
      const source = {
        entity: { name: 'iPhone 15' },
        children: [{ id: 'c1' }, { id: 'c2' }, null, { name: 'no-id' }],
      };

      expect(transform(adapter, source, 'entity.name', 'string').value).toBe(
        'iPhone 15',
      );
      expect(transform(adapter, source, 'children[].id', 'json').value).toEqual(
        ['c1', 'c2'],
      );
    });

    it('resolves [key] lookups against the root object', () => {
      const source = {
        variantKey: 'k128',
        serviceTemplate: {
          variantSchema: { options: { k128: { label: '128 GB' } } },
        },
      };

      expect(
        transform(
          adapter,
          source,
          'serviceTemplate.variantSchema.options[variantKey].label',
          'string',
        ).value,
      ).toBe('128 GB');
    });

    it("resolves [key] lookups in a list by the items' key (variantSchema options)", () => {
      const source = {
        variantKey: 'premium',
        serviceTemplate: {
          variantSchema: {
            options: [
              { key: 'original', label: 'Original' },
              { key: 'premium', label: 'Premium' },
            ],
          },
        },
      };

      expect(
        transform(
          adapter,
          source,
          'serviceTemplate.variantSchema.options[variantKey].label',
          'string',
        ).value,
      ).toBe('Premium');
    });

    it('string: missing values become an empty string', () => {
      expect(transform(adapter, {}, 'missing', 'string').value).toBe('');
      expect(transform(adapter, { n: 5 }, 'n', 'string').value).toBe('5');
    });

    it('string: objects become JSON, never "[object Object]"', () => {
      const sourceData = { metadata: { color: 'black' }, tags: ['a', 'b'] };
      expect(transform(adapter, sourceData, 'metadata', 'string').value).toBe(
        '{"color":"black"}',
      );
      expect(transform(adapter, sourceData, 'tags', 'string').value).toBe(
        'a,b',
      );
    });

    it('number: reports an error for non-numeric input', () => {
      expect(transform(adapter, { n: '12.5' }, 'n', 'number')).toEqual({
        field: 'out',
        value: 12.5,
      });
      expect(transform(adapter, { n: 'abc' }, 'n', 'number').error).toMatch(
        /Invalid number/,
      );
    });

    it('number: a missing value is empty, not 0', () => {
      expect(transform(adapter, { n: null }, 'n', 'number').value).toBe('');
      expect(transform(adapter, {}, 'n', 'number').value).toBe('');
      expect(transform(adapter, { n: 0 }, 'n', 'number').value).toBe(0);
    });

    it('money: the price with the record currency', () => {
      const repair = { price: 649, currency: 'SEK' };
      expect(transform(adapter, repair, 'price', 'money')).toEqual({
        field: 'out',
        value: { amount: '649.00', currency_code: 'SEK' },
      });
      expect(
        transform(
          adapter,
          { price: '1299.5', currency: 'EUR' },
          'price',
          'money',
        ).value,
      ).toEqual({ amount: '1299.50', currency_code: 'EUR' });
    });

    it('money: a missing price clears the field', () => {
      expect(
        transform(adapter, { price: null, currency: 'SEK' }, 'price', 'money')
          .value,
      ).toBe('');
    });

    it('money: refuses a non-number, a list or a missing currency', () => {
      expect(
        transform(adapter, { price: 'abc', currency: 'SEK' }, 'price', 'money')
          .error,
      ).toMatch(/Invalid money/);
      expect(
        transform(adapter, { p: [649], currency: 'SEK' }, 'p', 'money').error,
      ).toMatch(/Invalid money/);
      expect(
        transform(adapter, { price: 649 }, 'price', 'money').error,
      ).toMatch(/Invalid money/);
    });

    it('price: applies the multiplier and formats to two decimals', () => {
      expect(transform(adapter, { p: 10 }, 'p', 'price').value).toBe('10.00');
      expect(
        transform(adapter, { p: 10 }, 'p', 'price', { multiplier: 1.2 }).value,
      ).toBe('12.00');
    });

    it('image: rejects invalid URLs and allows empty values', () => {
      expect(
        transform(adapter, { img: 'https://x.test/a.png' }, 'img', 'image')
          .value,
      ).toBe('https://x.test/a.png');
      expect(
        transform(adapter, { img: 'not a url' }, 'img', 'image').error,
      ).toMatch(/Invalid URL/);
      expect(transform(adapter, {}, 'img', 'image')).toEqual({
        field: 'out',
        value: '',
      });
    });

    it('json: parses JSON strings and passes other values through', () => {
      expect(transform(adapter, { j: '{"a":1}' }, 'j', 'json').value).toEqual({
        a: 1,
      });
      expect(transform(adapter, { j: 'plain' }, 'j', 'json').value).toBe(
        'plain',
      );
    });

    it('template: fills {{path}} placeholders from source data', () => {
      const result = transform(
        adapter,
        { name: 'Screen', entity: { name: 'iPhone' } },
        '',
        'template',
        {
          template: '{{ entity.name }} {{name}} repair{{missing}}',
        },
      );
      expect(result.value).toBe('iPhone Screen repair');
    });

    it('html: resolves description placeholders from service data', () => {
      const source = {
        name: 'Battery',
        entity: { name: 'iPhone 15' },
        variantKey: 'oem',
        // Sync data sends the option's label
        variantLabel: 'Original',
        description: {
          html_template:
            '<p>{service_name} for {entity_name} ({variant_name})</p>',
          placeholders: ['service_name', 'entity_name', 'variant_name'],
        },
      };

      expect(transform(adapter, source, 'description', 'html').value).toBe(
        '<p>Battery for iPhone 15 (Original)</p>',
      );
    });

    it('multi_line_text: strips tags, keeps line breaks and decodes entities', () => {
      const html =
        '<h2>Title</h2><p>One&nbsp;&amp; two</p><ul><li>a</li><li>b</li></ul>';
      expect(
        transform(adapter, { d: html }, 'd', 'multi_line_text').value,
      ).toBe('Title\n\nOne & two\n\na\nb');
    });
  });

  describe('transformFieldAsync: shopify_reference_gid', () => {
    const credentials = {} as ShopifyCredentials;
    const config = { resourceType: 'node', targetType: 'metaobject' };
    const gids: Record<string, string> = {
      n1: 'gid://shopify/Metaobject/1',
      n2: 'gid://shopify/Metaobject/2',
    };

    let findByResource: jest.Mock;
    let adapter: ShopifyAdapter;

    const run = (
      sourceData: Record<string, unknown>,
      internalField: string,
      cfg = config,
    ) =>
      adapter.transformFieldAsync(
        {
          sourceData,
          fieldMapping: {
            internalField,
            externalField: 'out',
            transformer: 'shopify_reference_gid',
            config: cfg,
          },
        },
        'tenant-1',
        credentials,
      );

    beforeEach(() => {
      jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
      findByResource = jest.fn(
        (_t: string, _p: string, _rt: string, id: string) =>
          Promise.resolve(gids[id] ? { externalId: gids[id] } : null),
      );
      adapter = new ShopifyAdapter(undefined, {
        findByResource,
      } as unknown as SyncResourceService);
    });

    afterEach(() => jest.restoreAllMocks());

    it('looks up a single id scoped to tenant, provider and target type', async () => {
      await expect(run({ parent: { id: 'n1' } }, 'parent.id')).resolves.toEqual(
        {
          field: 'out',
          value: gids.n1,
        },
      );
      expect(findByResource).toHaveBeenCalledWith(
        'tenant-1',
        'shopify',
        'node',
        'n1',
        'metaobject',
      );
    });

    it('returns an empty value without lookup when the source is empty', async () => {
      await expect(run({}, 'parent.id')).resolves.toEqual({
        field: 'out',
        value: '',
      });
      expect(findByResource).not.toHaveBeenCalled();
    });

    it('errors when config is missing resourceType or targetType', async () => {
      const result = await run({ parent: 'n1' }, 'parent', {} as typeof config);
      expect(result.error).toMatch(/requires resourceType and targetType/);
    });

    it('reports an unsynced single reference as an error', async () => {
      const result = await run({ parent: 'missing' }, 'parent');
      expect(result.value).toBe('');
      expect(result.error).toMatch(/has not been synced/);
      // Stage 2 marks it pending; an event sync does not store it as a field error
      expect(isPendingReference(result.error ?? '')).toBe(true);
    });

    it('maps arrays of objects in descending position order', async () => {
      const source = {
        children: [
          { id: 'n1', position: 1 },
          { id: 'n2', position: 5 },
        ],
      };
      await expect(run(source, 'children')).resolves.toEqual({
        field: 'out',
        value: [gids.n2, gids.n1],
      });
    });

    it('returns found GIDs plus an error listing unsynced array items', async () => {
      const result = await run({ ids: ['n1', 'missing', 'n2'] }, 'ids');
      expect(result.value).toEqual([gids.n1, gids.n2]);
      expect(result.error).toMatch(/node:missing/);
    });

    describe('a node collection that will never exist', () => {
      const collection = { resourceType: 'node', targetType: 'collection' };
      // 'product' pages get collections; 'service' and navigation pages do not
      const nodeGetsCollection = jest.fn((_t: string, _p: string, id: string) =>
        Promise.resolve(id.startsWith('product')),
      );
      beforeEach(() => {
        adapter = new ShopifyAdapter(
          undefined,
          { findByResource } as unknown as SyncResourceService,
          { nodeGetsCollection } as unknown as CollectionRuleResolverService,
        );
      });

      it('is an empty reference, not a pending one', async () => {
        await expect(
          run({ id: 'service-page' }, 'id', collection),
        ).resolves.toEqual({
          field: 'out',
          value: '',
        });
        expect(nodeGetsCollection).toHaveBeenCalledWith(
          'tenant-1',
          'shopify',
          'service-page',
        );
      });

      it('is left out of a list without an error', async () => {
        await expect(
          run({ ids: ['service-page', 'nav-page'] }, 'ids', collection),
        ).resolves.toEqual({ field: 'out', value: [] });
      });

      it('a page that gets a collection but has none yet is still pending', async () => {
        const result = await run({ id: 'product-page' }, 'id', collection);
        expect(isPendingReference(result.error ?? '')).toBe(true);
      });

      it('only collections of nodes are checked', async () => {
        const result = await run({ id: 'service-page' }, 'id');
        expect(isPendingReference(result.error ?? '')).toBe(true);
      });
    });

    it('fails cleanly when SyncResourceService is not provided', async () => {
      adapter = new ShopifyAdapter();
      const result = await run({ parent: 'n1' }, 'parent');
      expect(result.error).toMatch(/not properly initialized/);
    });
  });

  describe('transformRecordAsync', () => {
    it('builds nested output and leaves errored fields out of the payload', async () => {
      const adapter = new ShopifyAdapter();
      const { data, errors } = await adapter.transformRecordAsync(
        { name: 'Screen', qty: 'x' },
        [
          {
            internalField: 'name',
            externalField: 'fields.title',
            transformer: 'string',
            enabled: true,
          },
          {
            internalField: 'qty',
            externalField: 'fields.qty',
            transformer: 'number',
            enabled: true,
          },
          {
            internalField: 'name',
            externalField: 'fields.off',
            transformer: 'string',
            enabled: false,
          },
        ],
        'tenant-1',
        {} as ShopifyCredentials,
      );

      expect(data).toEqual({ fields: { title: 'Screen' } });
      expect(errors).toHaveLength(1);
    });
  });

  describe('shopify_image_gid upload failures', () => {
    const imageMapping = [
      {
        internalField: 'image',
        externalField: 'fields.image',
        transformer: 'shopify_image_gid',
        enabled: true,
      },
      {
        internalField: 'name',
        externalField: 'fields.name',
        transformer: 'string',
        enabled: true,
      },
    ];
    const adapterUploading = (upload: jest.Mock) =>
      new ShopifyAdapter(
        { uploadImageFromUrl: upload } as never,
        {
          // Not uploaded before
          findByResource: jest.fn().mockResolvedValue(null),
          upsert: jest.fn(),
        } as unknown as SyncResourceService,
      );
    const source = { image: 'https://res.cloudinary.com/x/a.jpg', name: 'A' };

    it('fails the record on a transient Shopify error, so the target is retried', async () => {
      const adapter = adapterUploading(
        jest.fn().mockRejectedValue(new ShopifyTransientError('503', true)),
      );
      await expect(
        adapter.transformRecordAsync(
          source,
          imageMapping,
          't1',
          {} as ShopifyCredentials,
        ),
      ).rejects.toBeInstanceOf(ShopifyTransientError);
    });

    it('leaves out only the image when its URL cannot be uploaded', async () => {
      const adapter = adapterUploading(
        jest
          .fn()
          .mockRejectedValue(new Error('Download refused: private address')),
      );
      const result = await adapter.transformRecordAsync(
        source,
        imageMapping,
        't1',
        {} as ShopifyCredentials,
      );
      expect(result.data).toEqual({ fields: { name: 'A' } });
      expect(result.errors).toEqual([
        'Image upload error for image: Download refused: private address',
      ]);
    });
  });

  describe('shopify_image_gid preview (no credentials)', () => {
    const context = {
      sourceData: { image: 'https://res.cloudinary.com/x/a.jpg' },
      fieldMapping: {
        internalField: 'image',
        externalField: 'fields.image',
        transformer: 'shopify_image_gid',
      },
    };
    const adapterWith = (existingGid: string | null, upload: jest.Mock) =>
      new ShopifyAdapter(
        { uploadImageFromUrl: upload } as never,
        {
          findByResource: jest
            .fn()
            .mockResolvedValue(existingGid && { externalId: existingGid }),
          upsert: jest.fn(),
        } as unknown as SyncResourceService,
      );

    it('shows the URL of an image not uploaded yet, without uploading it', async () => {
      const upload = jest.fn();
      const result = await adapterWith(null, upload).transformFieldAsync(
        context,
        't1',
        null,
      );
      expect(upload).not.toHaveBeenCalled();
      expect(result.value).toBe('https://res.cloudinary.com/x/a.jpg');
      expect(result.error).toBeUndefined();
      expect(result.note).toContain('uploads it');
    });

    it('shows the file GID of an image uploaded before', async () => {
      const result = await adapterWith(
        'gid://shopify/MediaImage/1',
        jest.fn(),
      ).transformFieldAsync(context, 't1', null);
      expect(result).toEqual({
        field: 'fields.image',
        value: 'gid://shopify/MediaImage/1',
      });
    });
  });
});
