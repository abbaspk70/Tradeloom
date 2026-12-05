import { describeDeleteImpact } from './common.contracts';
import { LoginSchema } from './auth.contracts';
import { CreateEntitySchema, UpdateEntitySchema } from './entity.contracts';
import {
  BulkCreateServiceTemplateSchema,
  CreateServiceTemplateSchema,
  GenerateServiceRequestSchema,
  ServiceOptionsSchema,
} from './service.contracts';

describe('resource contracts', () => {
  describe('null handling', () => {
    it('passes null through for nullable columns (the UI clears values this way)', () => {
      expect(
        UpdateEntitySchema.parse({ parentId: null, entityTypeId: null }),
      ).toMatchObject({
        parentId: null,
        entityTypeId: null,
      });
      expect(
        CreateEntitySchema.parse({ name: 'Apple', parentId: null }).parentId,
      ).toBeNull();
    });

    it('treats null as "not provided" for NOT NULL columns', () => {
      const parsed = UpdateEntitySchema.parse({ name: null, position: null });
      expect(parsed.name).toBeUndefined();
      expect(parsed.position).toBeUndefined();
    });
  });

  describe('identifiers and emails', () => {
    it('accepts any UUID version for @IsUUID() fields', () => {
      expect(
        CreateEntitySchema.safeParse({
          name: 'a',
          parentId: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
        }).success,
      ).toBe(true);
      expect(
        CreateEntitySchema.safeParse({ name: 'a', parentId: 'nope' }).success,
      ).toBe(false);
    });

    it('accepts unicode emails like class-validator did, and still requires a TLD', () => {
      expect(
        LoginSchema.safeParse({ email: 'jörg@exämple.de', password: 'secret1' })
          .success,
      ).toBe(true);
      expect(
        LoginSchema.safeParse({ email: 'a@b', password: 'secret1' }).success,
      ).toBe(false);
    });
  });

  describe('service templates', () => {
    const base = { key: 'screen', name: 'Screen' };

    // Free-form metadata was retired for custom fields (docs/design/repair-page-data.md)
    it('no longer takes metadata', () => {
      expect(
        CreateServiceTemplateSchema.safeParse({ ...base, metadata: { a: 1 } })
          .success,
      ).toBe(false);
    });

    it('rejects arrays where a nested object is expected', () => {
      expect(
        CreateServiceTemplateSchema.safeParse({ ...base, description: [{}] })
          .success,
      ).toBe(false);
    });

    it('takes the icon as a web address, and no longer ui or isPrimary', () => {
      const icon = (iconUrl: unknown) =>
        CreateServiceTemplateSchema.safeParse({ ...base, iconUrl }).success;
      expect(icon('https://cdn.example/icon.svg')).toBe(true);
      expect(icon(null)).toBe(true);
      expect(icon('')).toBe(true);
      expect(icon('icon.svg')).toBe(false);
      expect(
        CreateServiceTemplateSchema.safeParse({ ...base, ui: { icon: 'x' } })
          .success,
      ).toBe(false);
      expect(
        CreateServiceTemplateSchema.safeParse({ ...base, isPrimary: true })
          .success,
      ).toBe(false);
    });

    it('takes CSV JSON columns as strings in bulk import', () => {
      expect(
        BulkCreateServiceTemplateSchema.safeParse({
          ...base,
          description: '{"html_template":"<p/>"}',
        }).success,
      ).toBe(true);
      expect(
        BulkCreateServiceTemplateSchema.safeParse({
          ...base,
          description: { html_template: '<p/>' },
        }).success,
      ).toBe(false);
    });
  });

  it('GenerateServiceRequestSchema requires selections to map ids to string lists', () => {
    const base = { entityIds: ['e1'], templateIds: ['t1'] };
    expect(
      GenerateServiceRequestSchema.safeParse({
        ...base,
        optionSelections: { t1: ['8f1d6b52-0d2c-4c5e-9a43-3f0f1c2b7a11'] },
      }).success,
    ).toBe(true);
    expect(
      GenerateServiceRequestSchema.safeParse({
        ...base,
        optionSelections: { t1: 'oem' },
      }).success,
    ).toBe(false);
    expect(
      GenerateServiceRequestSchema.safeParse({
        ...base,
        entityVariantSelections: [],
      }).success,
    ).toBe(false);
  });
});

describe('ServiceOptionsSchema', () => {
  const ok = (options: unknown) =>
    ServiceOptionsSchema.safeParse(options).success;

  it('takes one option, named or not', () => {
    expect(ok([{}])).toBe(true);
    expect(ok([{ label: 'Original' }])).toBe(true);
  });

  it('needs at least one option, a name on each of several, and distinct names', () => {
    expect(ok([])).toBe(false);
    expect(ok([{ label: 'Original' }, {}])).toBe(false);
    expect(ok([{ label: 'Original' }, { label: 'original' }])).toBe(false);
    expect(ok([{ label: 'Original' }, { label: 'Premium' }])).toBe(true);
  });

  it('keeps keys lowercase', () => {
    expect(ok([{ label: 'Original', key: 'Original' }])).toBe(false);
    expect(ok([{ label: 'Original', key: 'original_1' }])).toBe(true);
  });
});

describe('describeDeleteImpact', () => {
  const none = { entities: 0, nodes: 0, services: 0, unlinkedNodes: 0 };

  it('is null when nothing else goes', () => {
    expect(describeDeleteImpact(none)).toBeNull();
  });

  it('lists what is deleted and unlinked', () => {
    expect(
      describeDeleteImpact({
        ...none,
        entities: 3,
        services: 25,
        unlinkedNodes: 4,
      }),
    ).toBe(
      'Also deletes 3 child entities and 25 services, and unlinks 4 nodes',
    );
    expect(describeDeleteImpact({ ...none, nodes: 1 })).toBe(
      'Also deletes 1 child node',
    );
    expect(describeDeleteImpact({ ...none, unlinkedNodes: 1 })).toBe(
      'Also unlinks 1 node',
    );
  });
});
