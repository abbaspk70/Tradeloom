'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { serviceApi } from '@/lib/api';
import type { RenameServicesPreview } from '@/types';

interface RenameServicesModalProps {
  // The service type whose services are renamed
  template: { id: string; name: string };
  onClose: () => void;
  onRenamed: (message: string) => void;
}

/**
 * Names a service type's services from its name pattern again (after the pattern or a
 * device name changed): a preview first, then the rename. URLs (slugs) change only when
 * chosen; the store keeps the old URL as a redirect.
 */
export function RenameServicesModal({ template, onClose, onRenamed }: RenameServicesModalProps) {
  const { getToken } = useAuth();
  const [slugs, setSlugs] = useState(false);
  // The preview of the current choice, keyed by it so a stale answer is not shown
  const [preview, setPreview] = useState<{ slugs: boolean; result: RenameServicesPreview } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    serviceApi
      .renamePreview(token, { serviceTemplateId: template.id, slugs })
      .then((result) => { if (!cancelled) setPreview({ slugs, result }); })
      .catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load the preview'); });
    return () => { cancelled = true; };
  }, [getToken, template.id, slugs]);

  const current = preview?.slugs === slugs ? preview.result : null;

  const handleRename = async () => {
    const token = getToken();
    if (!token) return;
    setIsRenaming(true);
    try {
      const result = await serviceApi.rename(token, { serviceTemplateId: template.id, slugs });
      onRenamed(
        `Renamed ${result.renamed} service(s)` +
          (result.skipped.length ? `; skipped ${result.skipped.length}:\n${result.skipped.join('\n')}` : ''),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename');
    } finally {
      setIsRenaming(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Rename ${template.name} services`} size="3xl">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          Names every service of this type from its name pattern. Use it after changing the pattern, or after renaming a
          device, option or device variant.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={slugs} onChange={(e) => setSlugs(e.target.checked)} className="mt-0.5 rounded" />
          <span>
            Also change their URLs (slugs)
            <span className="block text-xs text-gray-500">The store keeps each old URL as a redirect to the new one.</span>
          </span>
        </label>
        {error && <p className="text-sm text-red-600 whitespace-pre-line">{error}</p>}
        {!current ? (
          <p className="text-sm text-gray-500">Loading preview…</p>
        ) : current.total === 0 ? (
          <p className="text-sm text-gray-700">Every service already has the name the pattern gives it. Nothing to rename.</p>
        ) : (
          <>
            <p className="text-sm text-gray-700">
              {current.total} service(s) change
              {current.total > current.changes.length && ` (the first ${current.changes.length} are shown)`}:
            </p>
            <div className="max-h-96 overflow-y-auto border border-gray-200 rounded-lg">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs text-gray-500 sticky top-0">
                  <tr><th className="px-3 py-2 text-left">Now</th><th className="px-3 py-2 text-left">Becomes</th></tr>
                </thead>
                <tbody>
                  {current.changes.map((change) => (
                    <tr key={change.id} className="border-t border-gray-100 align-top">
                      <td className="px-3 py-2">
                        {change.name}
                        {change.newSlug !== change.slug && <div className="text-xs text-gray-400 font-mono">{change.slug}</div>}
                      </td>
                      <td className="px-3 py-2">
                        {change.newName}
                        {change.newSlug !== change.slug && <div className="text-xs text-gray-500 font-mono">{change.newSlug}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="flex justify-end gap-3 pt-2 border-t">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleRename}
            disabled={!current || current.total === 0 || isRenaming}
            className="px-4 py-2 text-sm text-white bg-blue-600 rounded-lg disabled:opacity-50"
          >
            {isRenaming ? 'Renaming…' : `Rename ${current?.total ?? ''} service(s)`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
