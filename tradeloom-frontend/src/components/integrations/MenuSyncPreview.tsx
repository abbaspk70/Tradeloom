'use client';

import { useTranslations } from 'use-intl';
import type { MenuSyncPreview } from '@/types';
import { Button, Modal } from '@/components/legacy';

// Longer lists are cut, with the number left out
const SHOWN = 40;

function ChangeList({ title, lines, tone }: { title: string; lines: string[]; tone: string }) {
  const t = useTranslations('integrationStore.menuPreview');
  if (lines.length === 0) return null;
  return (
    <div>
      <h4 className={`text-sm font-medium ${tone}`}>
        {title} ({lines.length})
      </h4>
      <ul className="mt-1 space-y-0.5 text-xs text-gray-700">
        {lines.slice(0, SHOWN).map((line, index) => (
          <li key={index} className="truncate" title={line}>
            {line}
          </li>
        ))}
        {lines.length > SHOWN && <li className="text-gray-500">{t('more', { count: lines.length - SHOWN })}</li>}
      </ul>
    </div>
  );
}

/**
 * What a menu sync would change, shown before it runs: the sync replaces the whole
 * menu in the store, so removed items include links added in Shopify by hand.
 */
export function MenuSyncPreviewModal({
  preview,
  menuHandle,
  isSyncing,
  onSync,
  onClose,
}: {
  preview: MenuSyncPreview | null;
  menuHandle: string;
  isSyncing: boolean;
  onSync: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('integrationStore.menuPreview');
  if (!preview) return null;
  const pathLabel = (path: string[]) => (path.length === 0 ? t('topLevel') : path.join(' › '));
  const changeCount =
    preview.added.length +
    preview.removed.length +
    preview.moved.length +
    preview.renamed.length +
    preview.reordered.length;

  return (
    <Modal isOpen onClose={onClose} title={t('title', { handle: menuHandle })} size="3xl">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          {preview.menuExists
            ? t('exists', { current: preview.currentCount, next: preview.newCount })
            : t('notExists', { handle: menuHandle, count: preview.newCount })}
          {preview.menuExists && changeCount === 0 && ` ${t('nothing')}`}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[60vh] overflow-y-auto">
          <ChangeList title={t('added')} tone="text-green-700" lines={preview.added.map(pathLabel)} />
          <ChangeList title={t('removed')} tone="text-red-700" lines={preview.removed.map(pathLabel)} />
          <ChangeList
            title={t('moved')}
            tone="text-blue-700"
            lines={preview.moved.map((move) => `${pathLabel(move.from)} → ${pathLabel(move.to)}`)}
          />
          <ChangeList
            title={t('renamed')}
            tone="text-blue-700"
            lines={preview.renamed.map((rename) => `${pathLabel(rename.path)} → ${rename.title}`)}
          />
          <ChangeList title={t('reordered')} tone="text-blue-700" lines={preview.reordered.map(pathLabel)} />
          <ChangeList
            title={t('skipped')}
            tone="text-yellow-700"
            lines={preview.skipped.map((page) => page.name)}
          />
          <ChangeList
            title={t('tooDeep')}
            tone="text-yellow-700"
            lines={preview.tooDeep.map((page) => page.name)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-gray-200">
          <Button variant="secondary" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button onClick={onSync} isLoading={isSyncing} disabled={preview.newCount === 0}>
            {t('sync')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
