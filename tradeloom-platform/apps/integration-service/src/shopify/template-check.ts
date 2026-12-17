import type { TemplateCheck, TemplateMismatch } from '@app/shared';
import type { StoreTemplate } from '../providers/shopify/shopify-api.service';

/** A synced store entry: a record's metaobject or collection */
export interface SyncedEntry {
  resourceType: TemplateMismatch['resourceType'];
  resourceId: string;
  targetType: TemplateMismatch['targetType'];
  externalId: string;
  externalHandle: string | null;
}

/** The record behind an entry: its name and its type's key */
export interface EntryRecord {
  name: string;
  typeKey: string | null;
}

/** A sync target config's key, as `findTemplateSuffix` matches it */
export function templateConfigKey(
  resourceType: string,
  typeKey: string,
  targetType: string,
): string {
  return `${resourceType}|${typeKey}|${targetType}`;
}

/**
 * The entries whose store template is not the one their type's config names.
 * Entries of deleted records and entries without a store page are left out; an
 * entry Shopify no longer has is counted, not listed.
 */
export function templateMismatches(
  entries: SyncedEntry[],
  recordOf: (entry: SyncedEntry) => EntryRecord | undefined,
  suffixByConfig: Map<string, string | null>,
  storeTemplates: Map<string, StoreTemplate>,
): TemplateCheck {
  const result: TemplateCheck = { mismatches: [], checked: 0, notInStore: 0 };
  for (const entry of entries) {
    const record = recordOf(entry);
    if (!record) continue;
    if (!storeTemplates.has(entry.externalId)) {
      result.notInStore++;
      continue;
    }
    const actual = storeTemplates.get(entry.externalId);
    if (actual === undefined) continue;
    result.checked++;
    const expected = record.typeKey
      ? (suffixByConfig.get(
          templateConfigKey(
            entry.resourceType,
            record.typeKey,
            entry.targetType,
          ),
        ) ?? null)
      : null;
    if (actual === expected) continue;
    result.mismatches.push({
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      name: record.name,
      typeKey: record.typeKey,
      targetType: entry.targetType,
      handle: entry.externalHandle,
      expected,
      actual,
    });
  }
  return result;
}
