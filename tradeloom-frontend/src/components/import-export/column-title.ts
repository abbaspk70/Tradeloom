import { useTranslations } from 'use-intl';
import type { ColumnDef } from './types';

/**
 * A column's and a group's names on screen, in the reader's language
 * (`importExport.columns.<key>`, `importExport.groups.<group>`); a column without a message (an
 * attribute's or a custom field's, named by the shop) shows its CSV header
 */
export function useColumnTitle() {
  const t = useTranslations('importExport');
  // Keys built from data: checked with has() first
  const named = (key: string, fallback: string) => (t.has(key as never) ? t(key as never) : fallback);
  return {
    columnTitle: (column: Pick<ColumnDef, 'key' | 'label'>) => named(`columns.${column.key}`, column.label),
    groupTitle: (group: string) => named(`groups.${group}`, group),
  };
}
