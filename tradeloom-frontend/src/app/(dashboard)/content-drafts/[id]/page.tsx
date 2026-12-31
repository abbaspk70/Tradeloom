'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';
import { ApiError, contentDraftApi } from '@/lib/api';
import type { ContentChangeSet, ContentDraft } from '@/types';
import { Button, Card, PageHeader } from '@/components/legacy';
import { DraftRow, SetStatusBadge } from '@/components/content-drafts/DraftRow';
import { groupDrafts, rulesByPage } from '@/components/content-drafts/draft-groups';
import { draftText } from '@/lib/api/error-text';

/**
 * One change set: its drafts by kind (new pages, changes, orders, collection rules),
 * one line each, opened for details; a page's rules are shown on its line. The set
 * applies in its stored order whatever the display. Admins leave drafts out and
 * approve or reject the set; everyone else only reads it.
 */
export default function ContentChangeSetPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('drafts');
  const tc = useTranslations('common');
  const localeTag = useLocaleTag();
  const when = (iso: string) => new Date(iso).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE });
  const { user, getToken } = useAuth();
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const [changeSet, setChangeSet] = useState<ContentChangeSet | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');
  const [openDrafts, setOpenDrafts] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [closedGroups, setClosedGroups] = useState<Set<ContentDraft['action']>>(new Set());
  const drafts = changeSet?.drafts;
  const groups = useMemo(() => groupDrafts(drafts ?? []), [drafts]);
  const rules = useMemo(() => rulesByPage(drafts ?? []), [drafts]);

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
        if (!cancelled) setError(err instanceof Error ? err.message : t('set.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, id, t]);

  const decide = async (action: 'approve' | 'reject') => {
    const token = getToken();
    if (!token || !changeSet) return;
    const included = changeSet.drafts.length - excluded.size;
    const question =
      action === 'approve'
        ? t('pages.confirmApprove', { included, total: changeSet.drafts.length })
        : t('set.confirmReject');
    if (!window.confirm(question)) return;
    setBusy(action);
    setError('');
    try {
      const decided =
        action === 'approve'
          ? await contentDraftApi.approve(token, changeSet.id, [...excluded], changeSet.updatedAt)
          : await contentDraftApi.reject(token, changeSet.id);
      setChangeSet(decided);
      setExcluded(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('set.decideFailed', { action }));
      // Drafts were added or replaced meanwhile: show the set as it is now
      if (err instanceof ApiError && err.status === 409) {
        setChangeSet(await contentDraftApi.getOne(token, changeSet.id).catch(() => changeSet));
      }
    } finally {
      setBusy(null);
    }
  };

  // Replaces a page change with the admin's edit; the set comes back with its new updatedAt
  const saveDraft = async (draft: ContentDraft, changes: Record<string, unknown>) => {
    const token = getToken();
    if (!token || !changeSet || draft.payload.action !== 'updateNode') return;
    try {
      const saved = await contentDraftApi.editDraft(token, changeSet.id, draft.id, {
        draft: { ...draft.payload, changes },
        seenUpdatedAt: changeSet.updatedAt,
      });
      setChangeSet(saved);
      setEditingId(null);
    } catch (err) {
      // Claude added or replaced drafts meanwhile: show the set as it is now
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
        setEditingId(null);
        setChangeSet(await contentDraftApi.getOne(token, changeSet.id).catch(() => changeSet));
        return;
      }
      throw err;
    }
  };

  const toggle = (draftId: string) => setExcluded((current) => toggled(current, draftId));
  const toggleOpen = (draftId: string) => setOpenDrafts((current) => toggled(current, draftId));
  const toggleGroup = (action: ContentDraft['action']) => setClosedGroups((current) => toggled(current, action));

  if (isLoading) return <p className="text-sm text-gray-500">{tc('loading')}</p>;
  if (!changeSet) {
    return (
      <div className="space-y-4">
        <Link href="/content-drafts" className="text-sm text-blue-700 hover:underline">
          {t('set.back')}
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
        {t('set.back')}
      </Link>
      <PageHeader
        title={changeSet.title}
        description={[
          t('set.drafted', { date: when(changeSet.createdAt) }),
          ...(changeSet.decidedAt ? [t('set.decided', { date: when(changeSet.decidedAt) })] : []),
        ].join(' · ')}
        actions={
          canDecide && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => void decide('reject')} isLoading={busy === 'reject'} disabled={!!busy}>
                {t('set.reject')}
              </Button>
              <Button
                onClick={() => void decide('approve')}
                isLoading={busy === 'approve'}
                disabled={!!busy || editingId !== null || excluded.size === changeSet.drafts.length}
              >
                {t('set.approve', { included: changeSet.drafts.length - excluded.size, total: changeSet.drafts.length })}
              </Button>
            </div>
          )
        }
      />

      {error && <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>}

      <Card>
        <div className="flex items-start justify-between gap-4">
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{changeSet.summary}</p>
          <SetStatusBadge status={changeSet.status} />
        </div>
        <p className="mt-3 text-sm text-gray-600">
          {[...actionCounts].map(([action, count]) => t('pages.actionCount', { count, action: t(`pages.action.${action}`) })).join(' · ')}
          {warningCount > 0 && <span className="ml-2 text-yellow-700">· {t('set.warnings', { count: warningCount })}</span>}
        </p>
        {changeSet.error && (
          <p className="mt-3 rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{draftText(changeSet.error)}</p>
        )}
        {isPending && (
          <p className="mt-3 text-xs text-gray-500">
            {t('set.orderNote', { count: changeSet.drafts.length })}
            {!changeSet.guidelinesUpdatedAt && ` · ${t('pages.noGuidelines')}`}
            {canDecide && ` · ${t('set.untick')}`}
            {isPending && !isAdmin && ` · ${t('set.onlyAdmins')}`}
          </p>
        )}
      </Card>

      <div className="flex justify-end gap-3 text-sm">
        <button
          type="button"
          className="text-blue-700 hover:underline"
          onClick={() => {
            setClosedGroups(new Set());
            setOpenDrafts(new Set(changeSet.drafts.map((draft) => draft.id)));
          }}
        >
          {t('pages.openAll')}
        </button>
        <button type="button" className="text-blue-700 hover:underline" onClick={() => setOpenDrafts(new Set())}>
          {t('pages.closeAll')}
        </button>
      </div>

      {groups.map(({ action, drafts: placed }) => {
        const closed = closedGroups.has(action);
        const leftOut = placed.filter(({ draft }) => excluded.has(draft.id) || draft.status === 'excluded').length;
        const warnings = placed.reduce((sum, { draft }) => sum + draft.warnings.length, 0);
        return (
          <section key={action} className="rounded-lg border border-gray-200 bg-white">
            <button
              type="button"
              onClick={() => toggleGroup(action)}
              aria-expanded={!closed}
              className="w-full flex items-baseline gap-2 px-4 py-3 text-left border-b border-gray-100"
            >
              <span className="text-gray-500 text-xs">{closed ? '▸' : '▾'}</span>
              <span className="font-semibold text-gray-900">{t(`pages.group.${action}`)}</span>
              <span className="text-sm text-gray-500">
                {placed.length}
                {leftOut > 0 && ` · ${t('pages.leftOut', { count: leftOut })}`}
              </span>
              {warnings > 0 && (
                <span className="text-sm text-yellow-700">
                  · {t('set.warnings', { count: warnings })}
                </span>
              )}
            </button>
            {!closed && (
              <div className="divide-y divide-gray-100">
                {placed.map(({ draft, index }) => (
                  <DraftRow
                    key={draft.id}
                    draft={draft}
                    index={index}
                    rules={rules.get(draft.id) ?? []}
                    open={openDrafts.has(draft.id)}
                    onOpenChange={() => toggleOpen(draft.id)}
                    selectable={canDecide}
                    included={!excluded.has(draft.id) && draft.status !== 'excluded'}
                    onToggle={() => toggle(draft.id)}
                    edit={
                      canDecide
                        ? {
                            editing: editingId === draft.id,
                            start: () => setEditingId(draft.id),
                            cancel: () => setEditingId(null),
                            save: (changes) => saveDraft(draft, changes),
                          }
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** A copy of the set with the value added, or removed when present */
function toggled<T>(current: Set<T>, value: T): Set<T> {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}
