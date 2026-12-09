'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, serviceDraftApi } from '@/lib/api';
import type { ServiceChangeSet, ServiceDraft } from '@/types';
import { Button, Card, PageHeader } from '@/components/ui';
import { DRAFT_STATUS, SET_STATUS, StatusBadge } from '@/components/content-drafts/DraftRow';
import { DraftChangesEditor } from '@/components/content-drafts/DraftChangesEditor';
import {
  FIELD_LABEL,
  changeRows,
  draftedValues,
  formatPercent,
  newServicesText,
  priceSummary,
  priceSummaryText,
  withDraftedValues,
  type ChangeRow,
} from '@/components/content-drafts/service-draft-summary';

const SECTION_LABEL: Record<ServiceDraft['action'], string> = {
  createService: 'New services',
  updateService: 'Service changes',
  updateServiceType: 'Service type changes',
  updateServiceOption: 'Option changes',
};
const SECTION_ORDER: ServiceDraft['action'][] = [
  'createService',
  'updateService',
  'updateServiceType',
  'updateServiceOption',
];

/**
 * One service change set: totals (new services, price changes) and warnings first,
 * then a table per kind (new services, services, service types, options) with each
 * field now → drafted; a new service shows its name and the values it gets. Admins untick
 * drafts to leave them out and approve or reject; the store changes on approval.
 */
export default function ServiceChangeSetPage() {
  const { id } = useParams<{ id: string }>();
  const { user, getToken } = useAuth();
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const [changeSet, setChangeSet] = useState<ServiceChangeSet | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    serviceDraftApi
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
        ? `Apply ${included} of ${changeSet.drafts.length} drafts? Prices and texts change at once and sync to the store.`
        : 'Reject this change set? None of its drafts are applied.';
    if (!window.confirm(question)) return;
    setBusy(action);
    setError('');
    try {
      const decided =
        action === 'approve'
          ? await serviceDraftApi.approve(token, changeSet.id, [...excluded], changeSet.updatedAt)
          : await serviceDraftApi.reject(token, changeSet.id);
      setChangeSet(decided);
      setExcluded(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : `The change set could not be ${action}d`);
      // Drafts were added or replaced meanwhile: show the set as it is now
      if (err instanceof ApiError && err.status === 409) {
        setChangeSet(await serviceDraftApi.getOne(token, changeSet.id).catch(() => changeSet));
      }
    } finally {
      setBusy(null);
    }
  };

  // Replaces a draft with the admin's edit; the set comes back with its new updatedAt
  const saveDraft = async (draft: ServiceDraft, changes: Record<string, unknown>) => {
    const token = getToken();
    if (!token || !changeSet) return;
    try {
      const saved = await serviceDraftApi.editDraft(token, changeSet.id, draft.id, {
        draft: withDraftedValues(draft, changes),
        seenUpdatedAt: changeSet.updatedAt,
      });
      setChangeSet(saved);
      setEditingId(null);
    } catch (err) {
      // Claude added or replaced drafts meanwhile: show the set as it is now
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
        setEditingId(null);
        setChangeSet(await serviceDraftApi.getOne(token, changeSet.id).catch(() => changeSet));
        return;
      }
      throw err;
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
        <Link href="/content-drafts?kind=services" className="text-sm text-blue-700 hover:underline">
          ← Drafts
        </Link>
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      </div>
    );
  }

  const isPending = changeSet.status === 'pending';
  const canDecide = isPending && isAdmin;
  const includedDrafts = changeSet.drafts.filter((draft) => !excluded.has(draft.id));
  const totals = [newServicesText(includedDrafts), priceSummaryText(priceSummary(includedDrafts))].filter(Boolean);
  const warned = changeSet.drafts.filter((draft) => draft.warnings.length > 0);

  return (
    <div className="space-y-6">
      <Link href="/content-drafts?kind=services" className="text-sm text-blue-700 hover:underline">
        ← Drafts
      </Link>
      <PageHeader
        title={changeSet.title}
        description={`Services · drafted ${new Date(changeSet.createdAt).toLocaleString()}${
          changeSet.decidedAt ? ` · decided ${new Date(changeSet.decidedAt).toLocaleString()}` : ''
        }`}
        actions={
          canDecide && (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => void decide('reject')}
                isLoading={busy === 'reject'}
                disabled={!!busy}
              >
                Reject
              </Button>
              <Button
                onClick={() => void decide('approve')}
                isLoading={busy === 'approve'}
                disabled={!!busy || editingId !== null || excluded.size === changeSet.drafts.length}
              >
                Approve {changeSet.drafts.length - excluded.size} of {changeSet.drafts.length}
              </Button>
            </div>
          )
        }
      />

      {error && (
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}

      <Card>
        <div className="flex items-start justify-between gap-4">
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{changeSet.summary}</p>
          <StatusBadge {...SET_STATUS[changeSet.status]} />
        </div>
        {totals.length > 0 && <p className="mt-3 text-sm font-medium text-gray-900">{totals.join(' · ')}</p>}
        {changeSet.error && (
          <p className="mt-3 rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
            {changeSet.error}
          </p>
        )}
        {warned.length > 0 && (
          <div className="mt-3 rounded border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
            <p className="font-medium">
              {warned.length} {warned.length === 1 ? 'draft has' : 'drafts have'} warnings
            </p>
            <ul className="mt-1 list-disc pl-5">
              {warned.slice(0, 20).map((draft) => (
                <li key={draft.id}>
                  {draft.position + 1}. {draft.view.target}: {draft.warnings.join('; ')}
                </li>
              ))}
              {warned.length > 20 && <li>… and {warned.length - 20} more below</li>}
            </ul>
          </div>
        )}
        {isPending && (
          <p className="mt-3 text-xs text-gray-500">
            {changeSet.drafts.length} drafts; numbers show the order they apply in
            {canDecide && ' · untick a draft to leave it out'}
            {!isAdmin && ' · only admins approve'}
          </p>
        )}
      </Card>

      {SECTION_ORDER.map((action) => {
        const drafts = changeSet.drafts.filter((draft) => draft.action === action);
        if (drafts.length === 0) return null;
        return (
          <section key={action} className="rounded-lg border border-gray-200 bg-white overflow-x-auto">
            <h2 className="px-4 py-3 border-b border-gray-100 font-semibold text-gray-900">
              {SECTION_LABEL[action]} <span className="text-sm font-normal text-gray-500">{drafts.length}</span>
            </h2>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-100">
                  {canDecide && <th className="py-2 pl-4 w-8" />}
                  <th className="py-2 px-4 font-medium w-10">#</th>
                  <th className="py-2 pr-4 font-medium">
                    {action === 'createService' || action === 'updateService' ? 'Service' : 'Record'}
                  </th>
                  <th className="py-2 pr-4 font-medium">{action === 'createService' ? 'Values' : 'Change'}</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((draft) => {
                  const included = !excluded.has(draft.id) && draft.status !== 'excluded';
                  return (
                    <tr key={draft.id} className={`border-b border-gray-100 align-top ${included ? '' : 'opacity-50'}`}>
                      {canDecide && (
                        <td className="py-2 pl-4">
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={() => toggle(draft.id)}
                            aria-label={`Include draft ${draft.position + 1}`}
                          />
                        </td>
                      )}
                      <td className="py-2 px-4 text-gray-500">{draft.position + 1}</td>
                      <td className="py-2 pr-4 text-gray-900">{draft.view.target}</td>
                      <td className="py-2 pr-4">
                        {editingId === draft.id ? (
                          <DraftChangesEditor
                            changes={draftedValues(draft)}
                            current={draft.view.current}
                            labels={FIELD_LABEL}
                            onSave={(changes) => saveDraft(draft, changes)}
                            onCancel={() => setEditingId(null)}
                          />
                        ) : (
                          <>
                            <ChangeList rows={changeRows(draft)} isNew={draft.action === 'createService'} />
                            {canDecide && (
                              <button
                                type="button"
                                className="mt-1 text-sm text-blue-700 hover:underline"
                                onClick={() => setEditingId(draft.id)}
                              >
                                Edit draft
                              </button>
                            )}
                          </>
                        )}
                        {draft.warnings.map((warning) => (
                          <p key={warning} className="text-yellow-700">
                            ⚠ {warning}
                          </p>
                        ))}
                      </td>
                      <td className="py-2 pr-4">
                        <StatusBadge {...DRAFT_STATUS[draft.status]} />
                        {draft.error && <p className="mt-1 text-xs text-red-700">{draft.error}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

/** A value as text: the agent's texts are shown as they are, never rendered as HTML */
function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  return JSON.stringify(value);
}

/** A new service has no values now: only what it gets */
function ChangeList({ rows, isNew }: { rows: ChangeRow[]; isNew: boolean }) {
  if (isNew && rows.length === 0) return <p className="text-gray-500">No values drafted</p>;
  return (
    <dl className="space-y-1">
      {rows.map((row) => (
        <div key={row.field} className="flex flex-wrap gap-x-2">
          <dt className="text-gray-500">{row.label}</dt>
          <dd className="text-gray-900 break-words">
            {!isNew && (
              <>
                <span className="text-gray-500 line-through decoration-gray-300">{show(row.current)}</span>
                {' → '}
              </>
            )}
            <span className="font-medium">{show(row.value)}</span>
            {row.percent !== null && (
              <span className={`ml-1 ${row.percent >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                ({formatPercent(row.percent)})
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
