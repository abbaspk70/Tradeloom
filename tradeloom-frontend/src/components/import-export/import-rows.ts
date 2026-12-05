import type { BulkImportEntityRow, BulkImportNodeRow } from '@/types';
import { clearedAsEmpty, optionalBoolean } from './cells';

// Row 1 is the header
const spreadsheetRow = (index: number) => index + 2;

/**
 * A CSV row as the entity import takes it. '-' clears the image, the parent and the type;
 * variants are replaced by what the row lists. Each 'attr:<key>' column replaces that
 * attribute's values with the ones it lists ('-' clears them, empty keeps them).
 */
export function toEntityImportRow(row: Record<string, string>): BulkImportEntityRow {
  const attributes: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    if (!key.startsWith('attr:') || !value?.trim()) continue;
    attributes[key.substring(5)] = clearedAsEmpty(value) ?? '';
  }
  return {
    name: row.name,
    slug: row.slug,
    image: clearedAsEmpty(row.image),
    imageAltText: clearedAsEmpty(row.imageAltText),
    parentName: clearedAsEmpty(row.parentName),
    entityType: clearedAsEmpty(row.entityType),
    variants: row.variants,
    attributes: Object.keys(attributes).length > 0 ? attributes : undefined,
  };
}

/**
 * A CSV row as the node import takes it. '-' clears the parent, entity, group, type, the
 * texts and the image; yes/no columns accept Swedish answers and refuse anything else.
 */
export function toNodeImportRow(row: Record<string, string>, index: number): BulkImportNodeRow {
  const rowNumber = spreadsheetRow(index);
  return {
    name: row.name,
    slug: row.slug,
    parentName: clearedAsEmpty(row.parentName),
    entityName: clearedAsEmpty(row.entityName),
    nodeGroupName: clearedAsEmpty(row.nodeGroupName),
    nodeTypeName: clearedAsEmpty(row.nodeTypeName),
    isActive: optionalBoolean(row.isActive, 'Active', rowNumber),
    isMenuItem: optionalBoolean(row.isMenuItem, 'Menu Item', rowNumber),
    isPrimary: optionalBoolean(row.isPrimary, 'Primary', rowNumber),
    title: clearedAsEmpty(row.title),
    shortDescription: clearedAsEmpty(row.shortDescription),
    descriptionHtml: clearedAsEmpty(row.descriptionHtml),
    seoTitle: clearedAsEmpty(row.seoTitle),
    seoDescription: clearedAsEmpty(row.seoDescription),
    imageAltText: clearedAsEmpty(row.imageAltText),
    image: clearedAsEmpty(row.image),
  };
}
