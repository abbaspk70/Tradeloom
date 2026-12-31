'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { Modal } from '@/components/legacy';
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
  const t = useTranslations('services.rename');
  const tc = useTranslations('common');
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
      .catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : t('previewFailed')); });
    return () => { cancelled = true; };
  }, [getToken, template.id, slugs, t]);

  const current = preview?.slugs === slugs ? preview.result : null;

  const handleRename = async () => {
    const token = getToken();
    if (!token) return;
    setIsRenaming(true);
    try {
      const result = await serviceApi.rename(token, { serviceTemplateId: template.id, slugs });
      onRenamed(
        t('renamed', { count: result.renamed }) +
          (result.skipped.length ? `\n${t('skipped', { count: result.skipped.length })}\n${result.skipped.join('\n')}` : ''),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'));
    } finally {
      setIsRenaming(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={t('title', { name: template.name })} size="3xl">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          {t('intro')}
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={slugs} onChange={(e) => setSlugs(e.target.checked)} className="mt-0.5 rounded" />
          <span>
            {t('slugs')}
            <span className="block text-xs text-gray-500">{t('slugsHint')}</span>
          </span>
        </label>
        {error && <p className="text-sm text-red-600 whitespace-pre-line">{error}</p>}
        {!current ? (
          <p className="text-sm text-gray-500">{t('loading')}</p>
        ) : current.total === 0 ? (
          <p className="text-sm text-gray-700">{t('nothing')}</p>
        ) : (
          <>
            <p className="text-sm text-gray-700">
              {t('changes', { count: current.total })}
              {current.total > current.changes.length && ` ${t('firstShown', { count: current.changes.length })}`}:
            </p>
            <div className="max-h-96 overflow-y-auto border border-gray-200 rounded-lg">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs text-gray-500 sticky top-0">
                  <tr><th className="px-3 py-2 text-left">{t('now')}</th><th className="px-3 py-2 text-left">{t('becomes')}</th></tr>
                </thead>
                <tbody>
                  {current.changes.map((change) => (
                    <tr key={change.id} className="border-t border-gray-100 align-top">
                      <td className="px-3 py-2">
                        {change.name}
                        {change.newSlug !== change.slug && <div className="text-xs text-gray-500 font-mono">{change.slug}</div>}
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
            {tc('cancel')}
          </button>
          <button
            type="button"
            onClick={handleRename}
            disabled={!current || current.total === 0 || isRenaming}
            className="px-4 py-2 text-sm text-white bg-blue-600 rounded-lg disabled:opacity-50"
          >
            {isRenaming ? t('renaming') : current ? t('renameCount', { count: current.total }) : t('rename')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
