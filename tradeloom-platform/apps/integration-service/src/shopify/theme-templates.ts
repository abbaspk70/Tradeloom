import type { ThemeTemplate } from '@app/shared';

// templates/metaobject/<type>[.<suffix>].json|liquid
const METAOBJECT_TEMPLATE =
  /^templates\/metaobject\/([^./]+)(?:\.([^/]+))?\.(?:json|liquid)$/;
// templates/collection[.<suffix>].json|liquid
const COLLECTION_TEMPLATE =
  /^templates\/collection(?:\.([^/]+))?\.(?:json|liquid)$/;

/**
 * The templates a sync target config can name, from a theme's file paths: a
 * metaobject type's and the collection's, default ones with suffix null. Other
 * templates (products, pages, customers) are left out.
 */
export function themeTemplates(filenames: string[]): ThemeTemplate[] {
  const templates: ThemeTemplate[] = [];
  for (const filename of filenames) {
    const metaobject = METAOBJECT_TEMPLATE.exec(filename);
    if (metaobject) {
      templates.push({
        filename,
        targetType: 'metaobject',
        metaobjectType: metaobject[1],
        suffix: metaobject[2] ?? null,
      });
      continue;
    }
    const collection = COLLECTION_TEMPLATE.exec(filename);
    if (collection) {
      templates.push({
        filename,
        targetType: 'collection',
        metaobjectType: null,
        suffix: collection[1] ?? null,
      });
    }
  }
  return templates.sort((a, b) => a.filename.localeCompare(b.filename));
}
