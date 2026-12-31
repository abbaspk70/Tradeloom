'use client';

import { ImageOff, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { LoadFailed } from '@/components/ui/load-failed';
import { Skeleton } from '@/components/ui/skeleton';
import { Thumbnail } from '@/components/ui/thumbnail';
import { toast } from '@/components/ui/toast';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import type { UnusedStoredImages } from '@tradeloom/contracts';
import { useDeleteUnusedImages, useUnusedImages } from './use-settings-tools';

/**
 * Images in the shop's image storage (Cloudinary) that no entity, page, node group or service
 * type uses: uploads in forms that were cancelled, images replaced before they were removed
 * automatically. Nothing is deleted until an admin selects images and confirms; the store keeps
 * its own copies, so it is not affected. Staff see the list (the gateway lets only admins delete).
 */
export function ImageStorageTab({ canEdit }: { canEdit: boolean }) {
  const t = useTranslations('settings.images');
  const report = useUnusedImages();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <Button size="sm" variant="outline" loading={report.isFetching} onClick={() => void report.refetch()}>
          <RefreshCw aria-hidden="true" />
          {t('refresh')}
        </Button>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      {report.isError && !report.data ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void report.refetch()} />
      ) : !report.data ? (
        <Skeleton className="h-48" aria-hidden="true" />
      ) : report.data.images.length === 0 ? (
        <EmptyState icon={ImageOff} title={t('noneTitle')}>
          {t('inUseText', { count: report.data.inUse })}
          {report.data.recent > 0 && ` ${t('recentNotOffered', { count: report.data.recent })}`}
        </EmptyState>
      ) : (
        // A new list (after a delete or Refresh) starts with nothing selected
        <ImageList key={report.dataUpdatedAt} report={report.data} canEdit={canEdit} />
      )}
    </Card>
  );
}

function ImageList({ report, canEdit }: { report: UnusedStoredImages; canEdit: boolean }) {
  const t = useTranslations('settings.images');
  const locale = useLocaleTag();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const remove = useDeleteUnusedImages();
  const { images } = report;
  const kilobytes = (bytes: number) => t('kilobytes', { size: Math.max(1, Math.round(bytes / 1024)).toLocaleString(locale) });
  const selectedBytes = images.filter((image) => selected.has(image.publicId)).reduce((sum, image) => sum + image.bytes, 0);
  const allSelected = selected.size === images.length;

  const toggle = (publicId: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(publicId)) next.delete(publicId);
      else next.add(publicId);
      return next;
    });

  const deleteSelected = () =>
    remove.mutate([...selected], {
      onSuccess: (result) => {
        setAsking(false);
        toast.success(result.skipped ? t('deletedSkipped', { count: result.deleted, skipped: result.skipped }) : t('deletedCount', { count: result.deleted }));
        if (result.failed.length) toast.error(t('failedCount', { count: result.failed.length }));
      },
      onError: (error) => toast.error(error instanceof Error ? error.message : t('deleteFailed')),
    });

  const counts = (
    <>
      {t('counts', { unused: images.length, inUse: report.inUse })}
      {report.recent > 0 && t('recentShort', { count: report.recent })}
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {canEdit ? (
          <div className="flex items-center gap-2">
            <Checkbox
              id="unused-images-all"
              checked={allSelected ? true : selected.size ? 'indeterminate' : false}
              onCheckedChange={() => setSelected(allSelected ? new Set() : new Set(images.map((image) => image.publicId)))}
            />
            <Label htmlFor="unused-images-all" className="font-normal">
              {t('selectAll')} <span className="text-muted-foreground">({counts})</span>
            </Label>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{counts}</p>
        )}
        {canEdit && (
          <Button variant="destructive" size="sm" disabled={selected.size === 0} onClick={() => setAsking(true)}>
            <Trash2 aria-hidden="true" />
            {selected.size ? t('deleteSize', { count: selected.size, size: kilobytes(selectedBytes) }) : t('deleteSelected')}
          </Button>
        )}
      </div>
      <ul className="max-h-[32rem] divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {images.map((image) => {
          const name = image.publicId.split('/').slice(1).join('/');
          const id = `unused-image-${image.publicId}`;
          return (
            <li key={image.publicId} className="flex items-center gap-3 px-3 py-2 text-sm">
              {canEdit && <Checkbox id={id} checked={selected.has(image.publicId)} onCheckedChange={() => toggle(image.publicId)} aria-label={t('selectImage', { name })} />}
              <Thumbnail src={image.url} alt="" size={32} className="size-8 shrink-0 rounded object-cover" />
              <a href={image.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-accent-foreground underline-offset-4 hover:underline">
                {name}
              </a>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                {kilobytes(image.bytes)}, {new Date(image.createdAt).toLocaleDateString(locale)}
              </span>
            </li>
          );
        })}
      </ul>
      {!canEdit && <p className="text-sm text-muted-foreground">{t('adminsOnly')}</p>}

      <AlertDialog open={asking} onOpenChange={(open) => !remove.isPending && setAsking(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('confirmDelete', { count: selected.size })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>{t('keep')}</AlertDialogCancel>
            <AlertDialogAction
              destructive
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                deleteSelected();
              }}
            >
              {t('deleteCount', { count: selected.size })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
