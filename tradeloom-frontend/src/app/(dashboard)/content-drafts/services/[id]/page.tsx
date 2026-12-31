'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';
import { ApiError, serviceDraftApi } from '@/lib/api';
import type { ServiceChangeSet, ServiceDraft } from '@/types';
import { Button, Card, PageHeader } from '@/components/legacy';
import { DraftStatusBadge, SetStatusBadge } from '@/components/content-drafts/DraftRow';
import { DraftChangesEditor } from '@/components/content-drafts/DraftChangesEditor';
import {
  changeRows,
  draftedValues,
  formatPercent,
  newServiceCount,
  priceSummary,
  withDraftedValues,
  type ChangeRow,
  type PriceSummary,
} from '@/components/content-drafts/service-draft-summary';
import { draftText } from '@/lib/api/error-text';

/** A service draft field's name (drafts.services.fields), else the field's own key */
function useServiceFieldLabel(): (field: string) => string {
  const t = useTranslations('drafts.services.fields');
  return (field) => (t.has(field as never) ? t(field as never) : field);
}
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
  const t = useTranslations('drafts');
  const tc = useTranslations('common');
  const localeTag = useLocaleTag();
  const when = (iso: string) => new Date(iso).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE });
  const { user, getToken } = useAuth();
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const [changeSet, setChangeSet] = useState<ServiceChangeSet | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const fieldLabel = useServiceFieldLabel();

  /** The set's price changes in one line: "42 prices: 38 up, 4 down, average +8 %" */
  const priceSummaryText = (summary: PriceSummary): string | null => {
    if (summary.count === 0) return null;
    const moves = [
      summary.up > 0 && t('services.up', { count: summary.up }),
      summary.down > 0 && t('services.down', { count: summary.down }),
    ].filter(Boolean);
    const prices = t('services.prices', { count: summary.count });
    const text = moves.length ? `${prices}: ${moves.join(', ')}` : prices;
    return summary.averagePercent === null
      ? text
      : `${text}, ${t('services.average', { percent: formatPercent(summary.averagePercent, localeTag) })}`;
  };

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
        ? t('services.confirmApprove', { included, total: changeSet.drafts.length })
        : t('set.confirmReject');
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
      setError(err instanceof Error ? err.message : t('set.decideFailed', { action }));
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

  if (isLoading) return <p className="text-sm text-gray-500">{tc('loading')}</p>;
  if (!changeSet) {
    return (
      <div className="space-y-4">
        <Link href="/content-drafts?kind=services" className="text-sm text-blue-700 hover:underline">
          {t('set.back')}
        </Link>
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      </div>
    );
  }

  const isPending = changeSet.status === 'pending';
  const canDecide = isPending && isAdmin;
  const includedDrafts = changeSet.drafts.filter((draft) => !excluded.has(draft.id));
  const newServices = newServiceCount(includedDrafts);
  const totals = [
    newServices > 0 && t('services.newServices', { count: newServices }),
    priceSummaryText(priceSummary(includedDrafts)),
  ].filter(Boolean);
  const warned = changeSet.drafts.filter((draft) => draft.warnings.length > 0);

  return (
    <div className="space-y-6">
      <Link href="/content-drafts?kind=services" className="text-sm text-blue-700 hover:underline">
        {t('set.back')}
      </Link>
      <PageHeader
        title={changeSet.title}
        description={[
          t('services.kind'), t('set.drafted', { date: when(changeSet.createdAt) }),
          ...(changeSet.decidedAt ? [t('set.decided', { date: when(changeSet.decidedAt) })] : []),
        ].join(' · ')}
        actions={
          canDecide && (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => void decide('reject')}
                isLoading={busy === 'reject'}
                disabled={!!busy}
              >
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

      {error && (
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}

      <Card>
        <div className="flex items-start justify-between gap-4">
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{changeSet.summary}</p>
          <SetStatusBadge status={changeSet.status} />
        </div>
        {totals.length > 0 && <p className="mt-3 text-sm font-medium text-gray-900">{totals.join(' · ')}</p>}
        {changeSet.error && (
          <p className="mt-3 rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
            {draftText(changeSet.error)}
          </p>
        )}
        {warned.length > 0 && (
          <div className="mt-3 rounded border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
            <p className="font-medium">
              {t('set.draftsWarned', { count: warned.length })}
            </p>
            <ul className="mt-1 list-disc pl-5">
              {warned.slice(0, 20).map((draft) => (
                <li key={draft.id}>
                  {draft.position + 1}. {draft.view.target}: {draft.warnings.join('; ')}
                </li>
              ))}
              {warned.length > 20 && <li>{t('set.andMore', { count: warned.length - 20 })}</li>}
            </ul>
          </div>
        )}
        {isPending && (
          <p className="mt-3 text-xs text-gray-500">
            {t('set.orderNote', { count: changeSet.drafts.length })}
            {canDecide && ` · ${t('set.untick')}`}
            {!isAdmin && ` · ${t('set.onlyAdmins')}`}
          </p>
        )}
      </Card>

      {SECTION_ORDER.map((action) => {
        const drafts = changeSet.drafts.filter((draft) => draft.action === action);
        if (drafts.length === 0) return null;
        return (
          <section key={action} className="rounded-lg border border-gray-200 bg-white overflow-x-auto">
            <h2 className="px-4 py-3 border-b border-gray-100 font-semibold text-gray-900">
              {t(`services.section.${action}`)} <span className="text-sm font-normal text-gray-500">{drafts.length}</span>
            </h2>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-100">
                  {canDecide && <th className="py-2 pl-4 w-8" />}
                  <th className="py-2 px-4 font-medium w-10">#</th>
                  <th className="py-2 pr-4 font-medium">
                    {action === 'createService' || action === 'updateService' ? t('services.service') : t('services.record')}
                  </th>
                  <th className="py-2 pr-4 font-medium">{action === 'createService' ? t('services.values') : t('services.change')}</th>
                  <th className="py-2 pr-4 font-medium">{t('set.status')}</th>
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
                            aria-label={t('set.includeDraft', { number: draft.position + 1 })}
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
                            label={fieldLabel}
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
                                {t('set.editDraft')}
                              </button>
                            )}
                          </>
                        )}
                        {draft.warnings.map((warning) => (
                          <p key={warning} className="text-yellow-700">
                            ⚠ {draftText(warning)}
                          </p>
                        ))}
                      </td>
                      <td className="py-2 pr-4">
                        <DraftStatusBadge status={draft.status} />
                        {draft.error && <p className="mt-1 text-xs text-red-700">{draftText(draft.error)}</p>}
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
function show(value: unknown, yesNo: { yes: string; no: string }): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? yesNo.yes : yesNo.no;
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  return JSON.stringify(value);
}

/** A new service has no values now: only what it gets */
function ChangeList({ rows, isNew }: { rows: ChangeRow[]; isNew: boolean }) {
  const t = useTranslations('drafts.services');
  const tk = useTranslations('catalog');
  const localeTag = useLocaleTag();
  const label = useServiceFieldLabel();
  const yesNo = { yes: tk('yes'), no: tk('no') };
  if (isNew && rows.length === 0) return <p className="text-gray-500">{t('noValues')}</p>;
  return (
    <dl className="space-y-1">
      {rows.map((row) => (
        <div key={row.field} className="flex flex-wrap gap-x-2">
          <dt className="text-gray-500">{label(row.field)}</dt>
          <dd className="text-gray-900 break-words">
            {!isNew && (
              <>
                <span className="text-gray-500 line-through decoration-gray-300">{show(row.current, yesNo)}</span>
                {' → '}
              </>
            )}
            <span className="font-medium">{show(row.value, yesNo)}</span>
            {row.percent !== null && (
              <span className={`ml-1 ${row.percent >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                ({formatPercent(row.percent, localeTag)})
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
