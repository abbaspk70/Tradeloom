import { useCallback } from 'react';
import { useTranslations } from 'use-intl';
import type { DeleteImpact } from '@tradeloom/contracts';
import { useLocaleTag } from '@/i18n/use-locale-tag';

type ImpactKey = 'childEntities' | 'childPages' | 'services' | 'pages';
type SentenceKey = 'alsoDeletes' | 'alsoUnlinks' | 'alsoDeletesAndUnlinks';
/** The `deleteConfirm` messages */
export type DeleteConfirmTranslate = (
  key: ImpactKey | SentenceKey | 'ask',
  values: Record<string, string | number>,
) => string;

/** Whether the delete takes anything with it, so it must be sent with cascade */
export const deleteTakesMore = (impact: DeleteImpact) =>
  impact.entities + impact.nodes + impact.services + impact.unlinkedNodes > 0;

/**
 * The question before a delete, naming what it takes with it ("Also deletes 3 child entities
 * and 25 services, and unlinks 4 pages."), in the reader's language
 */
export function deleteConfirmText(
  name: string,
  impact: DeleteImpact,
  t: DeleteConfirmTranslate,
  localeTag: string,
): string {
  const removed = (
    [
      ['childEntities', impact.entities],
      ['childPages', impact.nodes],
      ['services', impact.services],
    ] as const
  )
    .filter(([, count]) => count > 0)
    .map(([key, count]) => t(key, { count }));
  const records = new Intl.ListFormat(localeTag, { type: 'conjunction' }).format(removed);
  const pages = impact.unlinkedNodes > 0 ? t('pages', { count: impact.unlinkedNodes }) : null;
  const also =
    removed.length > 0 && pages
      ? t('alsoDeletesAndUnlinks', { records, pages })
      : removed.length > 0
        ? t('alsoDeletes', { records })
        : pages
          ? t('alsoUnlinks', { pages })
          : null;
  const ask = t('ask', { name });
  return also ? `${ask}\n\n${also}` : ask;
}

/**
 * Asks before deleting, naming what the delete takes with it (child records, services,
 * unlinked pages). The function returns null when cancelled, otherwise whether the delete must
 * be sent with cascade.
 */
export function useConfirmDeleteWithImpact() {
  const t = useTranslations('deleteConfirm');
  const localeTag = useLocaleTag();
  return useCallback(
    (name: string, impact: DeleteImpact): { cascade: boolean } | null =>
      confirm(deleteConfirmText(name, impact, t as unknown as DeleteConfirmTranslate, localeTag))
        ? { cascade: deleteTakesMore(impact) }
        : null,
    [t, localeTag],
  );
}
