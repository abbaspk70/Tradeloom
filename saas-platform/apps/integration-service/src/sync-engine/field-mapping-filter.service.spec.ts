import { FieldMappingFilterService } from './field-mapping-filter.service';

const mapping = (
  id: string,
  transformer: string,
  overrides: Partial<{
    enabled: boolean;
    config: Record<string, unknown> | null;
  }> = {},
) => ({
  id,
  internalField: `${id}.in`,
  externalField: `${id}.out`,
  transformer,
  enabled: true,
  config: null,
  ...overrides,
});

describe('FieldMappingFilterService', () => {
  const service = new FieldMappingFilterService();

  describe('splitFieldMappings', () => {
    it('sends shopify_reference_gid to Stage 2 and everything else to Stage 1', () => {
      const { dataFields, referenceFields } = service.splitFieldMappings([
        mapping('name', 'string'),
        mapping('image', 'shopify_image_gid'),
        mapping('parent', 'shopify_reference_gid'),
        mapping('body', 'richtext'),
        mapping('children', 'shopify_reference_gid'),
      ]);

      expect(dataFields.map((m) => m.id)).toEqual(['name', 'image', 'body']);
      expect(referenceFields.map((m) => m.id)).toEqual(['parent', 'children']);
    });

    it('drops disabled mappings from both stages', () => {
      const { dataFields, referenceFields } = service.splitFieldMappings([
        mapping('name', 'string', { enabled: false }),
        mapping('parent', 'shopify_reference_gid', { enabled: false }),
      ]);

      expect(dataFields).toEqual([]);
      expect(referenceFields).toEqual([]);
    });

    it('normalizes a null config to undefined', () => {
      const { dataFields, referenceFields } = service.splitFieldMappings([
        mapping('name', 'string', { config: null }),
        mapping('parent', 'shopify_reference_gid', {
          config: { resourceType: 'node', targetType: 'metaobject' },
        }),
      ]);

      expect(dataFields[0].config).toBeUndefined();
      expect(referenceFields[0].config).toEqual({
        resourceType: 'node',
        targetType: 'metaobject',
      });
    });
  });

  describe('hasReferenceFields', () => {
    it('is true only when an enabled reference mapping exists', () => {
      expect(service.hasReferenceFields([mapping('a', 'string')])).toBe(false);
      expect(
        service.hasReferenceFields([
          mapping('a', 'shopify_reference_gid', { enabled: false }),
        ]),
      ).toBe(false);
      expect(
        service.hasReferenceFields([mapping('a', 'shopify_reference_gid')]),
      ).toBe(true);
    });
  });

  describe('getReferenceFields / getDataFields', () => {
    it('partition enabled mappings the same way as splitFieldMappings', () => {
      const all = [
        mapping('name', 'string'),
        mapping('parent', 'shopify_reference_gid'),
        mapping('off', 'string', { enabled: false }),
      ];

      expect(service.getDataFields(all).map((m) => m.id)).toEqual(['name']);
      expect(service.getReferenceFields(all).map((m) => m.id)).toEqual([
        'parent',
      ]);
    });
  });
});
