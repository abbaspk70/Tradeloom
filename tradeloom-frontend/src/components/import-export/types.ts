import type { ReactNode } from 'react';

export type ImportExportRecord = 'entity' | 'page' | 'service';

export interface ColumnDef {
  /** Canonical field key used in parsed rows, e.g. 'name', 'parentName', 'attr:color'. */
  key: string;
  /** The column's header in the CSV file (English in every language, so files keep working); the
   *  screens show `importExport.columns.<key>` when there is one (useColumnTitle) */
  label: string;
  /** Import: marks this column as required; export: column is always included and locked. */
  required?: boolean;
  /**
   * Additional header aliases accepted during CSV import (beyond key and label).
   * All values are normalized (lowercase, no spaces/underscores) before matching.
   */
  aliases?: string[];
  /** Group in the export column selector, e.g. 'Basic', 'SEO', 'Attributes' (`importExport.groups.<group>`). */
  group?: string;
  /** Whether this column should be pre-checked in the export column selector. Defaults to true. */
  defaultSelected?: boolean;
}

export interface ImportResult {
  created: number;
  updated: number;
  errors: Array<{ row?: number; error: string } | string>;
}

export interface ImportExportDrawerProps {
  isOpen: boolean;
  /** Which tab to show when the drawer opens. Defaults to 'import'. */
  defaultTab?: 'import' | 'export';
  onClose: () => void;
  onImportSuccess: () => void;
  getToken: () => string | null;
  /** What the rows are: names them on screen (`importExport.records.<record>`) */
  record: ImportExportRecord;

  // ---- Import ----
  /** Column definitions used for header matching and validation. */
  importColumns: ColumnDef[];
  /** Example rows for the template CSV download. */
  templateRows: Record<string, string>[];
  /**
   * Domain-specific import handler. Receives raw parsed rows (canonical keys)
   * and returns the import result. Should call the relevant bulk-import API.
   */
  onImport: (token: string, rows: Record<string, string>[]) => Promise<ImportResult>;
  /**
   * Optional extra content shown below the import result (e.g. a background
   * processing notice). Receives the parsed rows for inspection.
   */
  importResultExtra?: (parsedRows: Record<string, string>[]) => ReactNode;
  /** Optional domain notes in the CSV format guide (e.g. how to clear a value). */
  formatNote?: ReactNode;

  // ---- Export ----
  /** Full list of columns available for export. */
  exportColumns: ColumnDef[];
  /**
   * Domain-specific export handler. Receives selected column keys and scope.
   * Should generate and download the CSV file.
   */
  onExport: (
    token: string,
    selectedColumnKeys: string[],
    scope: 'all' | 'selected',
  ) => Promise<void>;
  /**
   * IDs of items currently selected in the parent page's tree/list.
   * When provided and non-empty, enables the "Selected only" scope option.
   */
  preSelectedIds?: Set<string>;
  /** Size of the pre-selection when the rows are not all loaded (server-paginated lists). */
  preSelectedCount?: number;
  /** The pre-selection is the list's filter (shown as "Filtered results"), not ticked rows */
  filteredSelection?: boolean;
}
