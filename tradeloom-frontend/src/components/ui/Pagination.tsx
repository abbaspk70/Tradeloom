'use client';

import type { PageMeta } from '@/types';
import { Button } from './Button';

interface PaginationProps {
  meta: PageMeta;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}

/** "Showing 51–100 of 3,477" with previous/next buttons, for paginated list endpoints. */
export function Pagination({ meta, onPageChange, disabled = false }: PaginationProps) {
  if (meta.total === 0) return null;
  const first = (meta.page - 1) * meta.limit + 1;
  const last = Math.min(meta.page * meta.limit, meta.total);

  return (
    <div className="flex items-center justify-between gap-4 pt-4 text-sm text-gray-600">
      <span>
        Showing {first.toLocaleString()}–{last.toLocaleString()} of {meta.total.toLocaleString()}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onPageChange(meta.page - 1)}
          disabled={disabled || meta.page <= 1}
        >
          Previous
        </Button>
        <span>
          Page {meta.page} of {Math.max(meta.totalPages, 1)}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onPageChange(meta.page + 1)}
          disabled={disabled || meta.page >= meta.totalPages}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
