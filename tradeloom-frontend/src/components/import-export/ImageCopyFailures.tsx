'use client';

import React, { useEffect, useState } from 'react';
import type { ImageCopyFailure } from '@tradeloom/contracts';
import { imageApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface ImageCopyFailuresProps {
  resourceType: 'entity' | 'node';
  // What the screen calls its records, e.g. "entity" or "page"
  recordLabel: string;
}

/**
 * Imported images that could not be copied to Cloudinary (image-service retries each
 * three times in the background). The record kept its image; the list stays until
 * dismissed or a month old. Nothing is shown when there are none.
 */
export function ImageCopyFailures({ resourceType, recordLabel }: ImageCopyFailuresProps) {
  const { getToken } = useAuth();
  const [failures, setFailures] = useState<ImageCopyFailure[]>([]);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    imageApi
      .copyFailures(token, resourceType)
      .then((rows) => {
        if (!cancelled) {
          setFailures(rows);
          setError('');
        }
      })
      // A missing list must not block the screen: say so in the box only if it had rows
      .catch(() => {
        if (!cancelled) setError('The list of failed image copies could not be loaded.');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, resourceType, reload]);

  const dismiss = async (ids: string[]) => {
    const token = getToken();
    if (!token) return;
    try {
      await Promise.all(ids.map((id) => imageApi.dismissCopyFailure(token, id)));
      setFailures((rows) => rows.filter((row) => !ids.includes(row.id)));
    } catch {
      setError('Could not dismiss; try again.');
      setReload((n) => n + 1);
    }
  };

  if (failures.length === 0) return null;
  const count = failures.length;
  return (
    <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-lg text-sm space-y-2">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium">
            {count} imported image{count > 1 ? 's' : ''} could not be copied
          </p>
          <p className="text-xs mt-1">
            Each {recordLabel} kept its previous image. Fix the address and import again, or upload the image in
            its form.
          </p>
        </div>
        <div className="flex gap-3 shrink-0 text-xs">
          <button type="button" className="underline" onClick={() => setReload((n) => n + 1)}>
            Check again
          </button>
          <button type="button" className="underline" onClick={() => dismiss(failures.map((f) => f.id))}>
            Dismiss all
          </button>
        </div>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      <ul className="divide-y divide-amber-200 max-h-60 overflow-y-auto">
        {failures.map((failure) => (
          <li key={failure.id} className="py-2 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="font-medium">{failure.recordName ?? `${recordLabel} ${failure.resourceId}`}</p>
              <p className="text-xs break-all">
                <a href={failure.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                  {failure.sourceUrl}
                </a>
              </p>
              <p className="text-xs text-amber-800">
                {failure.reason} · {new Date(failure.failedAt).toLocaleString()}
              </p>
            </div>
            <button type="button" className="text-xs underline shrink-0" onClick={() => dismiss([failure.id])}>
              Dismiss
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
