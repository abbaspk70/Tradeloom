'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import type { DeleteUnusedStoredImagesResult, UnusedStoredImages } from '@tradeloom/contracts';
import { imageApi } from '@/lib/api';
import { Button, Card, CardHeader, Thumbnail } from '@/components/legacy';

// The API deletes up to 100 images per request
const DELETE_CHUNK = 100;

const kilobytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} kB`;

/**
 * Images in the shop's image storage (Cloudinary) that no entity, page, node group
 * or service type uses: uploads in forms that were cancelled, images replaced before
 * they were removed automatically. Nothing is deleted until the user selects images
 * and confirms; the store keeps its own copies, so it is not affected.
 */
export function ImageStorageTab({ getToken }: { getToken: () => string | null }) {
  const t = useTranslations('settings.images');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const [report, setReport] = useState<UnusedStoredImages | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reload, setReload] = useState(0);
  const [loadedKey, setLoadedKey] = useState(-1);
  const [error, setError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [result, setResult] = useState<DeleteUnusedStoredImagesResult | null>(null);
  const isLoading = loadedKey !== reload;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    imageApi
      .unusedStored(token)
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
  }, [getToken, reload, t]);

  const images = report?.images ?? [];
  const selectedBytes = images.filter((image) => selected.has(image.publicId)).reduce((sum, image) => sum + image.bytes, 0);
  const toggle = (publicId: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(publicId)) next.delete(publicId);
      else next.add(publicId);
      return next;
    });

  const deleteSelected = async () => {
    const token = getToken();
    const ids = [...selected];
    if (!token || ids.length === 0) return;
    if (!window.confirm(t('confirmDelete', { count: ids.length }))) {
      return;
    }
    setIsDeleting(true);
    setError('');
    const total: DeleteUnusedStoredImagesResult = { deleted: 0, skipped: 0, failed: [] };
    try {
      for (let start = 0; start < ids.length; start += DELETE_CHUNK) {
        const part = await imageApi.deleteUnusedStored(token, ids.slice(start, start + DELETE_CHUNK));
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
    <Card>
      <CardHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button variant="secondary" onClick={() => setReload((n) => n + 1)} disabled={isLoading}>
            {t('refresh')}
          </Button>
        }
      />
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {result && (
          <p className="text-sm text-gray-700">
            {t('deleted', { count: result.deleted })}
            {result.skipped > 0 && t('skipped', { count: result.skipped })}
            {result.failed.length > 0 &&
              t('failed', { count: result.failed.length, list: result.failed.map((f) => `${f.publicId} (${f.error})`).join('; ') })}
            .
          </p>
        )}
        {isLoading && !report ? (
          <p className="text-sm text-gray-500">{tc('loading')}</p>
        ) : !report ? null : images.length === 0 ? (
          <p className="text-sm text-gray-500">
            {t('noneUnused', { inUse: report.inUse })}
            {report.recent > 0 && t('recentNotOffered', { count: report.recent })}
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.size === images.length}
                  onChange={(e) => setSelected(e.target.checked ? new Set(images.map((i) => i.publicId)) : new Set())}
                />
                {t('counts', { unused: images.length, inUse: report.inUse })}
                {report.recent > 0 && t('recentShort', { count: report.recent })}
              </label>
              <Button variant="danger" onClick={deleteSelected} disabled={selected.size === 0 || isDeleting}>
                {isDeleting ? t('deleting') : selected.size ? t('deleteSize', { count: selected.size, size: kilobytes(selectedBytes) }) : t('deleteNone')}
              </Button>
            </div>
            <ul className="divide-y divide-gray-200 border border-gray-200 rounded-lg max-h-[32rem] overflow-y-auto">
              {images.map((image) => (
                <li key={image.publicId} className="px-4 py-2 flex items-center gap-3 text-sm">
                  <input type="checkbox" checked={selected.has(image.publicId)} onChange={() => toggle(image.publicId)} />
                  <Thumbnail src={image.url} alt="" size={32} className="w-8 h-8 rounded object-cover bg-gray-100" />
                  <a href={image.url} target="_blank" rel="noopener noreferrer" className="truncate text-blue-700 hover:underline">
                    {image.publicId.split('/').slice(1).join('/')}
                  </a>
                  <span className="ml-auto shrink-0 text-xs text-gray-500">
                    {kilobytes(image.bytes)} · {new Date(image.createdAt).toLocaleDateString(locale)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}
