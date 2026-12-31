'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';
import type { DeleteUnusedImageFilesResult, UnusedImageFiles as Report } from '@tradeloom/contracts';
import { shopifyApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Button, Thumbnail } from '@/components/legacy';

// The API deletes up to 100 files per request
const DELETE_CHUNK = 100;

/**
 * Images Tradeloom uploaded to Shopify Files that no record uses any more (replaced
 * or removed images, deleted records). Nothing is deleted until the user selects
 * files and confirms; the server deletes only those still unused then.
 */
export function UnusedImageFiles({ connectionId }: { connectionId: string }) {
  const { getToken } = useAuth();
  const t = useTranslations('integrationStore.unusedFiles');
  const localeTag = useLocaleTag();
  const [report, setReport] = useState<Report | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reload, setReload] = useState(0);
  const [loadedKey, setLoadedKey] = useState(-1);
  const [error, setError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [result, setResult] = useState<DeleteUnusedImageFilesResult | null>(null);
  const isLoading = loadedKey !== reload;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    shopifyApi
      .getUnusedImageFiles(token, connectionId)
      .then((data) => {
        if (cancelled) return;
        setReport(data);
        setSelected(new Set());
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t('loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(reload);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, connectionId, reload, t]);

  const files = report?.files ?? [];
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const deleteSelected = async () => {
    const token = getToken();
    const ids = [...selected];
    if (!token || ids.length === 0) return;
    if (!window.confirm(t('confirm', { count: ids.length }))) {
      return;
    }
    setIsDeleting(true);
    setError('');
    const total: DeleteUnusedImageFilesResult = { deleted: 0, skipped: 0, failed: [] };
    try {
      for (let start = 0; start < ids.length; start += DELETE_CHUNK) {
        const part = await shopifyApi.deleteUnusedImageFiles(token, connectionId, ids.slice(start, start + DELETE_CHUNK));
        total.deleted += part.deleted;
        total.skipped += part.skipped;
        total.failed.push(...part.failed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('deleteFailed'));
    } finally {
      setResult(total);
      setIsDeleting(false);
      setReload((n) => n + 1);
    }
  };

  return (
    <div className="bg-white shadow rounded-lg p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-medium text-gray-900">{t('title')}</h2>
          <p className="text-sm text-gray-500 mt-1">{t('intro')}</p>
        </div>
        <Button variant="secondary" onClick={() => setReload((n) => n + 1)} disabled={isLoading}>
          {t('refresh')}
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && (
        <p className="text-sm text-gray-700">
          {[
            t('resultDeleted', { count: result.deleted }),
            ...(result.skipped > 0 ? [t('resultSkipped', { count: result.skipped })] : []),
            ...(result.failed.length > 0
              ? [t('resultFailed', { count: result.failed.length, list: result.failed.map((f) => `${f.url} (${f.error})`).join('; ') })]
              : []),
          ].join('; ')}
          .
        </p>
      )}
      {report && report.notSyncedRecords > 0 && (
        <p className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">
          {t('notSynced', { count: report.notSyncedRecords })}
        </p>
      )}

      {isLoading && !report ? (
        <p className="text-sm text-gray-500">{t('loading')}</p>
      ) : files.length === 0 ? (
        <p className="text-sm text-gray-500">
          {t('none')} {report && t('inUse', { count: report.inUse })}
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                aria-label={t('selectAll')}
                checked={selected.size === files.length}
                onChange={(e) => setSelected(e.target.checked ? new Set(files.map((f) => f.id)) : new Set())}
              />
              {t('summary', { unused: files.length, inUse: report?.inUse ?? 0 })}
            </label>
            <Button variant="danger" onClick={deleteSelected} disabled={selected.size === 0 || isDeleting}>
              {isDeleting ? t('deleting') : t('deleteButton', { count: selected.size })}
            </Button>
          </div>
          <ul className="divide-y divide-gray-200 border border-gray-200 rounded-lg max-h-[32rem] overflow-y-auto">
            {files.map((file) => (
              <li key={file.id} className="px-4 py-2 flex items-center gap-3 text-sm">
                <input type="checkbox" aria-label={t('select', { url: file.url })} checked={selected.has(file.id)} onChange={() => toggle(file.id)} />
                <Thumbnail src={file.url} alt="" size={32} className="w-8 h-8 rounded object-cover bg-gray-100" />
                <a href={file.url} target="_blank" rel="noopener noreferrer" className="truncate text-blue-700 hover:underline">
                  {file.url}
                </a>
                <span className="ml-auto shrink-0 text-xs text-gray-500">
                  {t('uploaded', { date: new Date(file.uploadedAt).toLocaleDateString(localeTag, { timeZone: SHOP_TIME_ZONE }) })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
