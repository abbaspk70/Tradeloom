'use client';

import type { PageMeta } from '@tradeloom/contracts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { Button } from './button';

interface PaginationProps {
  meta: PageMeta;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}

/** "Visar 51–100 av 3 477" with Föregående and Nästa, under a DataTable; nothing for an empty list */
export function Pagination({ meta, onPageChange, disabled = false }: PaginationProps) {
  const t = useTranslations('pagination');
  const locale = useLocaleTag();
  if (meta.total === 0) return null;
  const first = (meta.page - 1) * meta.limit + 1;
  const last = Math.min(meta.page * meta.limit, meta.total);
  const pages = Math.max(meta.totalPages, 1);

  return (
    <nav aria-label={t('label')} className="flex flex-wrap items-center justify-between gap-3 font-sans text-sm text-muted-foreground">
      <p>{t('showing', { first: first.toLocaleString(locale), last: last.toLocaleString(locale), total: meta.total.toLocaleString(locale) })}</p>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => onPageChange(meta.page - 1)} disabled={disabled || meta.page <= 1}>
            <ChevronLeft aria-hidden="true" />
            {t('previous')}
          </Button>
          <span aria-current="page">{t('page', { page: meta.page, pages })}</span>
          <Button variant="outline" size="sm" onClick={() => onPageChange(meta.page + 1)} disabled={disabled || meta.page >= pages}>
            {t('next')}
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      )}
    </nav>
  );
}
