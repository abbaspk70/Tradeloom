'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, tradeInDraftApi } from '@/lib/api';
import type { TradeInChangeSet, TradeInDraft } from '@/types';
import { Button, Card, PageHeader } from '@/components/ui';
import { DRAFT_STATUS, SET_STATUS, StatusBadge } from '@/components/content-drafts/DraftRow';
import { priceText, tradeInTotalsText } from '@/components/content-drafts/trade-in-draft-summary';

/**
 * One trade-in change set: per device its prices per size or its own page texts, and
 * the shared page templates and FAQ, each now → drafted. Admins untick drafts to leave
 * them out and approve or reject; approved drafts are saved as on the Trade-in screen
 * and the store's trade-in entries follow.
 */
export default function TradeInChangeSetPage() {
  const { id } = useParams<{ id: string }>();
  const { user, getToken } = useAuth();
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const [changeSet, setChangeSet] = useState<TradeInChangeSet | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    tradeInDraftApi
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
        ? `Save ${included} of ${changeSet.drafts.length} trade-in drafts? Customers see the prices and pages in the store at once.`
        : 'Reject this change set? Nothing changes.';
    if (!window.confirm(question)) return;
    setBusy(action);
    setError('');
    try {
      const decided =
        action === 'approve'
          ? await tradeInDraftApi.approve(token, changeSet.id, [...excluded], changeSet.updatedAt)
          : await tradeInDraftApi.reject(token, changeSet.id);
      setChangeSet(decided);
      setExcluded(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : `The change set could not be ${action}d`);
      // Drafts were added or replaced meanwhile: show the set as it is now
      if (err instanceof ApiError && err.status === 409) {
        setChangeSet(await tradeInDraftApi.getOne(token, changeSet.id).catch(() => changeSet));
      }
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
        <Link href="/content-drafts?kind=trade-in" className="text-sm text-blue-700 hover:underline">
          ← Drafts
        </Link>
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      </div>
    );
  }

  const isPending = changeSet.status === 'pending';
  const canDecide = isPending && isAdmin;
  const warned = changeSet.drafts.filter((draft) => draft.warnings.length > 0);
  const changedSince = changeSet.drafts.filter((draft) => draft.view.changedSince);
  const hasPrices = changeSet.drafts.some((draft) => draft.action === 'setTradeInPrices');
  const hasTexts = changeSet.drafts.some((draft) => draft.action !== 'setTradeInPrices');

  return (
    <div className="space-y-6">
      <Link href="/content-drafts?kind=trade-in" className="text-sm text-blue-700 hover:underline">
        ← Drafts
      </Link>
      <PageHeader
        title={changeSet.title}
        description={`Trade-in · drafted ${new Date(changeSet.createdAt).toLocaleString()}${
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
                disabled={!!busy || excluded.size === changeSet.drafts.length}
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
        <p className="mt-3 text-sm font-medium text-gray-900">{tradeInTotalsText(changeSet.drafts)}</p>
        {changeSet.error && (
          <p className="mt-3 rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
            {changeSet.error}
          </p>
        )}
        {changedSince.length > 0 && (
          <p className="mt-3 rounded border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
            {changedSince.length === 1 ? '1 draft’s' : `${changedSince.length} drafts’`} prices or texts changed after
            drafting: approving skips {changedSince.length === 1 ? 'it' : 'them'}. Ask Claude to draft{' '}
            {changedSince.length === 1 ? 'it' : 'them'} again.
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
                  {draft.view.entityName}: {draft.warnings.join('; ')}
                </li>
              ))}
              {warned.length > 20 && <li>… and {warned.length - 20} more below</li>}
            </ul>
          </div>
        )}
        {isPending && (
          <p className="mt-3 text-xs text-gray-500">
            {hasPrices && 'Each device’s whole price list is replaced: a size without a new price loses its price'}
            {hasPrices && hasTexts && ' · '}
            {hasTexts && 'Texts a draft leaves out stay as they are; an empty one means the template applies'}
            {canDecide && ' · untick a draft to leave it out'}
            {!isAdmin && ' · only admins approve'}
          </p>
        )}
      </Card>

      <section className="rounded-lg border border-gray-200 bg-white overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b border-gray-100">
              {canDecide && <th className="py-2 pl-4 w-8" />}
              <th className="py-2 px-4 font-medium">Device</th>
              <th className="py-2 pr-4 font-medium">Now → drafted</th>
              <th className="py-2 pr-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {changeSet.drafts.map((draft) => (
              <TradeInDraftRow
                key={draft.id}
                draft={draft}
                canDecide={canDecide}
                included={!excluded.has(draft.id) && draft.status !== 'excluded'}
                onToggle={() => toggle(draft.id)}
              />
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

const TEXT_LABELS: Record<string, string> = {
  description: 'Description',
  seoTitle: 'SEO title',
  seoDescription: 'SEO description',
  descriptionTemplate: 'Description template',
  seoTitleTemplate: 'SEO title template',
  seoDescriptionTemplate: 'SEO description template',
};

/** One draft: a device's price list (old → new per size), its own texts, or the templates */
function TradeInDraftRow({
  draft,
  canDecide,
  included,
  onToggle,
}: {
  draft: TradeInDraft;
  canDecide: boolean;
  included: boolean;
  onToggle: () => void;
}) {
  const { view } = draft;
  return (
    <tr className={`border-b border-gray-100 align-top ${included ? '' : 'opacity-50'}`}>
      {canDecide && (
        <td className="py-2 pl-4">
          <input
            type="checkbox"
            checked={included}
            onChange={onToggle}
            aria-label={`Include ${view.entityName}`}
          />
        </td>
      )}
      <td className="py-2 px-4">
        <p className="font-medium text-gray-900">{view.entityName}</p>
        {view.parentPath.length > 0 && <p className="text-xs text-gray-500">{view.parentPath.join(' › ')}</p>}
        {draft.warnings.map((warning) => (
          <p key={warning} className="mt-1 text-yellow-700">
            ⚠ {warning}
          </p>
        ))}
        {view.changedSince && (
          <p className="mt-1 text-yellow-700">⚠ Changed after drafting: approving skips this draft</p>
        )}
      </td>
      <td className="py-2 pr-4">
        {draft.action === 'setTradeInPrices' ? (
          <PriceRows draft={draft} />
        ) : (
          <TextChanges draft={draft} />
        )}
      </td>
      <td className="py-2 pr-4">
        <StatusBadge {...DRAFT_STATUS[draft.status]} />
        {draft.error && <p className="mt-1 text-xs text-red-700">{draft.error}</p>}
      </td>
    </tr>
  );
}

function PriceRows({ draft }: { draft: TradeInDraft }) {
  const { view } = draft;
  return (
    <>
      <p className="text-xs text-gray-500">Prices ({view.attributeName ?? 'size'})</p>
      <table className="text-sm">
        <tbody>
          {view.rows.map((row) => {
            const changed = row.before !== row.after;
            return (
              <tr key={row.size ?? 'one'}>
                <td className="pr-4 text-gray-500">{row.size ?? 'One price'}</td>
                <td className="pr-2 text-right text-gray-500">{priceText(row.before)}</td>
                <td className="pr-2 text-gray-400">→</td>
                <td className={`text-right ${changed ? 'font-medium text-gray-900' : 'text-gray-500'}`}>
                  {priceText(row.after)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

/** Drafted texts now → drafted, as plain text (agent texts are never rendered as HTML) */
function TextChanges({ draft }: { draft: TradeInDraft }) {
  const { view } = draft;
  const none = draft.action === 'setTradeInPageText' ? '— (the template applies)' : '— (none)';
  return (
    <div className="space-y-3 max-w-3xl">
      {view.texts.map((text) => (
        <div key={text.field}>
          <p className="text-xs font-medium text-gray-500">{TEXT_LABELS[text.field] ?? text.field}</p>
          <div className="grid grid-cols-2 gap-2">
            <TextBox text={text.before} none={none} />
            <TextBox text={text.after} none={none} changed={text.before !== text.after} />
          </div>
        </div>
      ))}
      {view.faq && (
        <div>
          <p className="text-xs font-medium text-gray-500">FAQ (every trade-in page)</p>
          <div className="grid grid-cols-2 gap-2">
            <FaqList items={view.faq.before} />
            <FaqList items={view.faq.after} changed />
          </div>
        </div>
      )}
    </div>
  );
}

function TextBox({ text, none, changed = false }: { text: string | null; none: string; changed?: boolean }) {
  return (
    <p
      className={`max-h-48 overflow-auto whitespace-pre-wrap break-words rounded border px-2 py-1 text-xs ${
        changed ? 'border-blue-200 bg-blue-50 text-gray-900' : 'border-gray-200 bg-gray-50 text-gray-600'
      }`}
    >
      {text ?? none}
    </p>
  );
}

function FaqList({ items, changed = false }: { items: { question: string; answer: string }[]; changed?: boolean }) {
  return (
    <ol
      className={`max-h-72 overflow-auto rounded border px-2 py-1 text-xs list-decimal pl-6 space-y-1 ${
        changed ? 'border-blue-200 bg-blue-50 text-gray-900' : 'border-gray-200 bg-gray-50 text-gray-600'
      }`}
    >
      {items.length === 0 && <li className="list-none -ml-4">— (none)</li>}
      {items.map((item, index) => (
        <li key={index}>
          <span className="font-medium">{item.question}</span>
          <span className="block whitespace-pre-wrap">{item.answer}</span>
        </li>
      ))}
    </ol>
  );
}
