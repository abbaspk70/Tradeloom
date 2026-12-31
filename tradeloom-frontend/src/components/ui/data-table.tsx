'use client';

import type { PageMeta } from '@tradeloom/contracts';
import { createColumnHelper, tableFeatures, useTable, type RowData } from '@tanstack/react-table';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { cn } from '@/lib/cn';
import { Pagination } from './pagination';
import { Skeleton } from './skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';

export interface DataTableColumn<T extends RowData> {
  id: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  className?: string;
}

interface DataTableProps<T extends RowData> {
  /** What the list is, for screen readers ("Förfrågningar") */
  label: string;
  columns: DataTableColumn<T>[];
  /** One page of rows; undefined while the first page loads */
  rows: T[] | undefined;
  getRowId: (row: T) => string;
  /** The row's one way in (ui-rules.md → 6): its first cell links there, a click anywhere on the row goes there */
  rowHref: (row: T) => string;
  /** The row as a card on a phone (the whole card is the link) */
  card: (row: T) => React.ReactNode;
  /** The row whose record is open beside the list */
  selectedId?: string;
  /** A new page or filter is loading while the old rows stay in view */
  fetching?: boolean;
  /** Shown when the page has no rows */
  empty: React.ReactNode;
  meta?: PageMeta;
  onPageChange?: (page: number) => void;
}

const features = tableFeatures({});
const SKELETON_ROWS = 5;

/**
 * A list over one page of a paginated endpoint (docs/design/ui-rules.md → 6): a table on a
 * computer, stacked cards on a phone, its pager under it. Filters, page and the open record
 * are the screen's, in the address (useListState); this only renders the page it is given.
 */
export function DataTable<T extends RowData>({ label, columns, rows, getRowId, rowHref, card, selectedId, fetching = false, empty, meta, onPageChange }: DataTableProps<T>) {
  const router = useRouter();
  const columnDefs = React.useMemo(() => {
    const helper = createColumnHelper<typeof features, T>();
    return helper.columns(columns.map((column) => helper.display({ id: column.id, header: () => column.header, cell: (context) => column.cell(context.row.original) })));
  }, [columns]);
  const data = React.useMemo(() => rows ?? [], [rows]);
  const table = useTable({ features, columns: columnDefs, data, getRowId: (row: T) => getRowId(row) });
  const classOf = (id: string) => columns.find((column) => column.id === id)?.className;

  if (rows === undefined) {
    return (
      <div role="status" aria-label={label} className="flex flex-col gap-2">
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <Skeleton key={index} className="h-14" />
        ))}
      </div>
    );
  }
  if (rows.length === 0) return <>{empty}</>;

  // A click on the row goes where its link goes, unless it was on a link or button of its own
  const openRow = (event: React.MouseEvent, href: string) => {
    if ((event.target as HTMLElement).closest('a, button, input, label')) return;
    router.push(href, { scroll: false });
  };

  return (
    <div className="flex flex-col gap-4" aria-busy={fetching || undefined}>
      <div className={cn('hidden transition-opacity md:block', fetching && 'opacity-60')}>
        <Table aria-label={label}>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header) => (
                  <TableHead key={header.id} className={classOf(header.column.id)}>
                    <table.FlexRender header={header} />
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => {
              const href = rowHref(row.original);
              return (
                <TableRow
                  key={row.id}
                  data-state={row.id === selectedId ? 'selected' : undefined}
                  className="cursor-pointer"
                  onClick={(event) => openRow(event, href)}
                >
                  {row.getAllCells().map((cell, index) => (
                    <TableCell key={cell.id} className={classOf(cell.column.id)}>
                      {index === 0 ? (
                        <Link href={href} scroll={false} className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <table.FlexRender cell={cell} />
                        </Link>
                      ) : (
                        <table.FlexRender cell={cell} />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <ul aria-label={label} className={cn('flex flex-col gap-2 transition-opacity md:hidden', fetching && 'opacity-60')}>
        {data.map((row) => {
          const id = getRowId(row);
          return (
            <li key={id}>
              <Link
                href={rowHref(row)}
                scroll={false}
                aria-current={id === selectedId ? 'true' : undefined}
                className="block rounded-xl border border-border bg-card p-4 text-card-foreground outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:bg-accent"
              >
                {card(row)}
              </Link>
            </li>
          );
        })}
      </ul>

      {meta && onPageChange && <Pagination meta={meta} onPageChange={onPageChange} disabled={fetching} />}
    </div>
  );
}
