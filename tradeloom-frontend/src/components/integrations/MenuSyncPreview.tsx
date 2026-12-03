'use client';

import type { MenuSyncPreview } from '@/types';
import { Button, Modal } from '@/components/ui';

// Longer lists are cut, with the number left out
const SHOWN = 40;

const pathLabel = (path: string[]) => (path.length === 0 ? '(top level)' : path.join(' › '));

function ChangeList({ title, lines, tone }: { title: string; lines: string[]; tone: string }) {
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
        {lines.length > SHOWN && <li className="text-gray-400">… and {lines.length - SHOWN} more</li>}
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
  if (!preview) return null;
  const changeCount =
    preview.added.length +
    preview.removed.length +
    preview.moved.length +
    preview.renamed.length +
    preview.reordered.length;

  return (
    <Modal isOpen onClose={onClose} title={`Menu sync preview: ${menuHandle}`} size="3xl">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          {preview.menuExists
            ? `The menu has ${preview.currentCount} items now and will have ${preview.newCount}.`
            : `The store has no menu "${menuHandle}" yet; the sync creates it with ${preview.newCount} items.`}
          {preview.menuExists && changeCount === 0 && ' Nothing changes.'}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[60vh] overflow-y-auto">
          <ChangeList title="Added" tone="text-green-700" lines={preview.added.map(pathLabel)} />
          <ChangeList title="Removed" tone="text-red-700" lines={preview.removed.map(pathLabel)} />
          <ChangeList
            title="Moved"
            tone="text-blue-700"
            lines={preview.moved.map((move) => `${pathLabel(move.from)} → ${pathLabel(move.to)}`)}
          />
          <ChangeList
            title="Renamed"
            tone="text-blue-700"
            lines={preview.renamed.map((rename) => `${pathLabel(rename.path)} → ${rename.title}`)}
          />
          <ChangeList title="New order under" tone="text-blue-700" lines={preview.reordered.map(pathLabel)} />
          <ChangeList
            title="Left out: no Shopify object yet"
            tone="text-yellow-700"
            lines={preview.skipped.map((page) => page.name)}
          />
          <ChangeList
            title="Left out: deeper than 3 levels"
            tone="text-yellow-700"
            lines={preview.tooDeep.map((page) => page.name)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-gray-200">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSync} isLoading={isSyncing} disabled={preview.newCount === 0}>
            Sync menu
          </Button>
        </div>
      </div>
    </Modal>
  );
}
