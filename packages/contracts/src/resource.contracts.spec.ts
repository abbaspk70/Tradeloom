import { describeDeleteImpact } from './common.contracts';
import { LoginSchema } from './auth.contracts';
import { CreateEntitySchema, UpdateEntitySchema } from './entity.contracts';
import {
  BulkCreateServiceTemplateSchema,
  CreateServiceTemplateSchema,
  GenerateServiceRequestSchema,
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

    it('requires metadata to be a JSON object', () => {
      expect(
        CreateServiceTemplateSchema.parse({ ...base, metadata: { a: 1 } })
          .metadata,
      ).toEqual({ a: 1 });
      expect(
        CreateServiceTemplateSchema.parse({ ...base, metadata: null }).metadata,
      ).toBeUndefined();
      expect(
        CreateServiceTemplateSchema.safeParse({ ...base, metadata: [1] })
          .success,
      ).toBe(false);
      expect(
        CreateServiceTemplateSchema.safeParse({ ...base, metadata: 'x' })
          .success,
      ).toBe(false);
    });

    it('rejects arrays where a nested object is expected', () => {
      expect(
        CreateServiceTemplateSchema.safeParse({ ...base, ui: [{}] }).success,
      ).toBe(false);
      expect(
        CreateServiceTemplateSchema.safeParse({ ...base, ui: { icon: 'x' } })
          .success,
      ).toBe(true);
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
        variantSelections: { t1: ['oem'] },
      }).success,
    ).toBe(true);
    expect(
      GenerateServiceRequestSchema.safeParse({
        ...base,
        variantSelections: { t1: 'oem' },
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
