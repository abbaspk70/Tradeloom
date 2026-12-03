'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { contentDraftApi } from '@/lib/api';
import type { ContentChangeSet, ContentDraft } from '@/types';
import { Button, Card, PageHeader } from '@/components/ui';
import { ACTION_LABEL, DraftCard, SET_STATUS, StatusBadge } from '@/components/content-drafts/DraftCard';

/**
 * One change set: its drafts in the order they apply. Admins leave drafts out and
 * approve or reject the set; everyone else only reads it.
 */
export default function ContentChangeSetPage() {
  const { id } = useParams<{ id: string }>();
  const { user, getToken } = useAuth();
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const [changeSet, setChangeSet] = useState<ContentChangeSet | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    contentDraftApi
      .getOne(token, id)
      .then((data) => {
        if (!cancelled) setChangeSet(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The change set could not be loaded');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, id]);

  const decide = async (action: 'approve' | 'reject') => {
    const token = getToken();
    if (!token || !changeSet) return;
    const included = changeSet.drafts.length - excluded.size;
    const question =
      action === 'approve'
        ? `Apply ${included} of ${changeSet.drafts.length} drafts? Pages change at once and sync to the store.`
        : 'Reject this change set? None of its drafts are applied.';
    if (!window.confirm(question)) return;
    setBusy(action);
    setError('');
    try {
      const decided =
        action === 'approve'
          ? await contentDraftApi.approve(token, changeSet.id, [...excluded])
          : await contentDraftApi.reject(token, changeSet.id);
      setChangeSet(decided);
      setExcluded(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : `The change set could not be ${action}d`);
    } finally {
      setBusy(null);
    }
  };

  const toggle = (draftId: string) =>
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(draftId)) next.delete(draftId);
      else next.add(draftId);
      return next;
    });

  if (isLoading) return <p className="text-sm text-gray-500">Loading…</p>;
  if (!changeSet) {
    return (
      <div className="space-y-4">
        <Link href="/content-drafts" className="text-sm text-blue-700 hover:underline">
          ← Drafts
        </Link>
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      </div>
    );
  }

  const isPending = changeSet.status === 'pending';
  const canDecide = isPending && isAdmin;
  const warningCount = changeSet.drafts.reduce((sum, draft) => sum + draft.warnings.length, 0);
  const actionCounts = new Map<ContentDraft['action'], number>();
  for (const draft of changeSet.drafts) actionCounts.set(draft.action, (actionCounts.get(draft.action) ?? 0) + 1);

  return (
    <div className="space-y-6">
      <Link href="/content-drafts" className="text-sm text-blue-700 hover:underline">
        ← Drafts
      </Link>
      <PageHeader
        title={changeSet.title}
        description={`Drafted ${new Date(changeSet.createdAt).toLocaleString()}${
          changeSet.decidedAt ? ` · decided ${new Date(changeSet.decidedAt).toLocaleString()}` : ''
        }`}
        actions={
          canDecide && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => void decide('reject')} isLoading={busy === 'reject'} disabled={!!busy}>
                Reject
              </Button>
              <Button
                onClick={() => void decide('approve')}
                isLoading={busy === 'approve'}
                disabled={!!busy || excluded.size === changeSet.drafts.length}
              >
                Approve {changeSet.drafts.length - excluded.size} of {changeSet.drafts.length}
              </Button>
            </div>
          )
        }
      />

      {error && <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>}

      <Card>
        <div className="flex items-start justify-between gap-4">
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{changeSet.summary}</p>
          <StatusBadge {...SET_STATUS[changeSet.status]} />
        </div>
        <p className="mt-3 text-sm text-gray-600">
          {[...actionCounts].map(([action, count]) => `${count} × ${ACTION_LABEL[action]}`).join(' · ')}
          {warningCount > 0 && <span className="ml-2 text-yellow-700">· {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}</span>}
        </p>
        {changeSet.error && (
          <p className="mt-3 rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{changeSet.error}</p>
        )}
        {isPending && (
          <p className="mt-3 text-xs text-gray-500">
            {changeSet.drafts.length} drafts, applied in this order
            {!changeSet.guidelinesUpdatedAt && ' · drafted before the shop saved content guidelines'}
            {canDecide && ' · untick a draft to leave it out'}
            {isPending && !isAdmin && ' · only admins approve'}
          </p>
        )}
      </Card>

      <div className="space-y-3">
        {changeSet.drafts.map((draft, index) => (
          <DraftCard
            key={draft.id}
            draft={draft}
            index={index}
            selectable={canDecide}
            included={!excluded.has(draft.id) && draft.status !== 'excluded'}
            onToggle={() => toggle(draft.id)}
          />
        ))}
      </div>
    </div>
  );
}
