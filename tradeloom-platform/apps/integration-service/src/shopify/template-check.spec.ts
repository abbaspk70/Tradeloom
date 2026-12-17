import { templateConfigKey, templateMismatches } from './template-check';
import type { EntryRecord, SyncedEntry } from './template-check';
import type { StoreTemplate } from '../providers/shopify/shopify-api.service';

const entry = (
  resourceId: string,
  resourceType: SyncedEntry['resourceType'] = 'entity',
  targetType: SyncedEntry['targetType'] = 'metaobject',
): SyncedEntry => ({
  resourceType,
  resourceId,
  targetType,
  externalId: `gid://shopify/Metaobject/${resourceId}`,
  externalHandle: `${resourceId}-handle`,
});

const records: Record<string, EntryRecord> = {
  iphone: { name: 'iPhone 15', typeKey: 'device' },
  pixel: { name: 'Pixel 8', typeKey: 'phone' },
  apple: { name: 'Apple', typeKey: 'brand' },
  untyped: { name: 'Untyped', typeKey: null },
  page: { name: 'Skärmbyte', typeKey: 'service' },
};
const configs = new Map<string, string | null>([
  [templateConfigKey('entity', 'device', 'metaobject'), 'device'],
  [templateConfigKey('entity', 'brand', 'metaobject'), 'brand'],
  [templateConfigKey('node', 'service', 'metaobject'), 'repairs'],
]);

const check = (entries: SyncedEntry[], store: Record<string, StoreTemplate>) =>
  templateMismatches(
    entries,
    (e) => records[e.resourceId],
    configs,
    new Map(
      Object.entries(store).map(([id, suffix]) => [
        `gid://shopify/Metaobject/${id}`,
        suffix,
      ]),
    ),
  );

describe('templateMismatches', () => {
  it('lists nothing when every entry has its config template', () => {
    expect(
      check([entry('iphone'), entry('apple'), entry('untyped')], {
        iphone: 'device',
        apple: 'brand',
        untyped: null,
      }),
    ).toEqual({ mismatches: [], checked: 3, notInStore: 0 });
  });

  it('lists an entry whose config names another template (the next sync sets it)', () => {
    const result = check([entry('iphone')], { iphone: null });
    expect(result.mismatches).toEqual([
      {
        resourceType: 'entity',
        resourceId: 'iphone',
        name: 'iPhone 15',
        typeKey: 'device',
        targetType: 'metaobject',
        handle: 'iphone-handle',
        expected: 'device',
        actual: null,
      },
    ]);
  });

  it('lists an entry that kept an old template while its type names none', () => {
    const result = check([entry('pixel')], { pixel: 'device' });
    expect(result.mismatches).toMatchObject([
      { name: 'Pixel 8', typeKey: 'phone', expected: null, actual: 'device' },
    ]);
  });

  it('matches the config by resource type and target type too', () => {
    const result = check([entry('page', 'node', 'collection')], {
      page: 'repairs',
    });
    expect(result.mismatches).toMatchObject([
      { targetType: 'collection', expected: null, actual: 'repairs' },
    ]);
  });

  it('counts entries Shopify no longer has, skips deleted records and entries without a store page', () => {
    const result = check(
      [entry('iphone'), entry('apple'), entry('gone'), entry('page', 'node')],
      { apple: 'brand', gone: 'device', page: undefined },
    );
    expect(result).toEqual({ mismatches: [], checked: 1, notInStore: 1 });
  });
});
