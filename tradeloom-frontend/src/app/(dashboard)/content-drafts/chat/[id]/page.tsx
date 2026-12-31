'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';
import { ApiError, chatDraftApi } from '@/lib/api';
import type { ChatChangeSet, ChatDraft } from '@/types';
import { Button, Card, PageHeader } from '@/components/legacy';
import { DraftStatusBadge, SetStatusBadge } from '@/components/content-drafts/DraftRow';
import { draftText } from '@/lib/api/error-text';

const BACK = '/content-drafts?kind=chat';

/**
 * One chat change set: the bot's questions and answers, a chat-only shop's own services and
 * the web pages the bot reads, each new, changed or removed, its fields now → drafted. Admins untick drafts to leave them
 * out and approve or reject; approved drafts are saved as on the Chat screen and the bot
 * answers from them at once.
 */
export default function ChatChangeSetPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('drafts');
  const tc = useTranslations('common');
  const localeTag = useLocaleTag();
  const when = (iso: string) => new Date(iso).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE });
  const { getToken } = useAuth();
  const [changeSet, setChangeSet] = useState<ChatChangeSet | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatDraftApi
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
        ? t('chat.confirmApprove', { included, total: changeSet.drafts.length })
        : t('chat.confirmReject');
    if (!window.confirm(question)) return;
    setBusy(action);
    setError('');
    try {
      const decided =
        action === 'approve'
          ? await chatDraftApi.approve(token, changeSet.id, [...excluded], changeSet.updatedAt)
          : await chatDraftApi.reject(token, changeSet.id);
      setChangeSet(decided);
      setExcluded(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('set.decideFailed', { action }));
      // Drafts were added or replaced meanwhile: show the set as it is now
      if (err instanceof ApiError && err.status === 409) {
        setChangeSet(await chatDraftApi.getOne(token, changeSet.id).catch(() => changeSet));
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

  if (isLoading) return <p className="text-sm text-gray-500">{tc('loading')}</p>;
  if (!changeSet) {
    return (
      <div className="space-y-4">
        <Link href={BACK} className="text-sm text-blue-700 hover:underline">
          {t('set.back')}
        </Link>
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      </div>
    );
  }

  const canDecide = changeSet.status === 'pending';
  const changedSince = changeSet.drafts.filter((draft) => draft.view.changedSince);
  const count = (kind: ChatDraft['view']['kind']) =>
    changeSet.drafts.filter((draft) => draft.view.kind === kind).length;

  return (
    <div className="space-y-6">
      <Link href={BACK} className="text-sm text-blue-700 hover:underline">
        {t('set.back')}
      </Link>
      <PageHeader
        title={changeSet.title}
        description={[
          t('chat.kind'),
          t('set.drafted', { date: when(changeSet.createdAt) }),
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
                disabled={!!busy || excluded.size === changeSet.drafts.length}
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
        <p className="mt-3 text-sm font-medium text-gray-900">
          {[
            count('question') > 0 && t('chat.questions', { count: count('question') }),
            count('service') > 0 && t('chat.services', { count: count('service') }),
            count('webPage') > 0 && t('chat.webPages', { count: count('webPage') }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {changeSet.error && (
          <p className="mt-3 rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
            {draftText(changeSet.error)}
          </p>
        )}
        {changedSince.length > 0 && (
          <p className="mt-3 rounded border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
            {t('chat.changedSince', { count: changedSince.length })}
          </p>
        )}
        {canDecide && <p className="mt-3 text-xs text-gray-500">{t('chat.atOnce')} · {t('set.untick')}</p>}
      </Card>

      <section className="rounded-lg border border-gray-200 bg-white overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b border-gray-100">
              {canDecide && <th className="py-2 pl-4 w-8" />}
              <th className="py-2 px-4 font-medium">{t('chat.draft')}</th>
              <th className="py-2 pr-4 font-medium">{t('chat.nowDrafted')}</th>
              <th className="py-2 pr-4 font-medium">{t('set.status')}</th>
            </tr>
          </thead>
          <tbody>
            {changeSet.drafts.map((draft) => (
              <ChatDraftRow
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

/** One draft: a question or service, new, changed or removed, each field now → drafted */
function ChatDraftRow({
  draft,
  canDecide,
  included,
  onToggle,
}: {
  draft: ChatDraft;
  canDecide: boolean;
  included: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('drafts.chat');
  const localeTag = useLocaleTag();
  const { view } = draft;
  const shown = (value: string | number | boolean | null) =>
    value === null
      ? t('none')
      : typeof value === 'boolean'
        ? t(value ? 'yes' : 'no')
        : typeof value === 'number'
          ? value.toLocaleString(localeTag)
          : value;
  return (
    <tr className={`border-b border-gray-100 align-top ${included ? '' : 'opacity-50'}`}>
      {canDecide && (
        <td className="py-2 pl-4">
          <input
            type="checkbox"
            checked={included}
            onChange={onToggle}
            aria-label={t('include', { name: view.name })}
          />
        </td>
      )}
      <td className="py-2 px-4 max-w-xs">
        <p className="text-xs text-gray-500">{t(`actions.${draft.payload.action}`)}</p>
        <p className="font-medium text-gray-900 break-words">{view.name}</p>
        {draft.warnings.map((warning) => (
          <p key={warning} className="mt-1 text-yellow-700">
            ⚠ {draftText(warning)}
          </p>
        ))}
        {view.changedSince && <p className="mt-1 text-yellow-700">⚠ {t('changedRow')}</p>}
      </td>
      <td className="py-2 pr-4">
        <div className="space-y-2 max-w-3xl">
          {view.fields.map((field) => (
            <div key={field.field}>
              <p className="text-xs font-medium text-gray-500">
                {t.has(`fields.${field.field}` as never) ? t(`fields.${field.field}` as never) : field.field}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <FieldBox text={shown(field.before)} />
                <FieldBox text={shown(field.after)} changed={field.before !== field.after} />
              </div>
            </div>
          ))}
        </div>
      </td>
      <td className="py-2 pr-4">
        <DraftStatusBadge status={draft.status} />
        {draft.error && <p className="mt-1 text-xs text-red-700">{draftText(draft.error)}</p>}
      </td>
    </tr>
  );
}

/** A value as plain text (agent texts are never rendered as HTML) */
function FieldBox({ text, changed = false }: { text: string; changed?: boolean }) {
  return (
    <p
      className={`max-h-48 overflow-auto whitespace-pre-wrap break-words rounded border px-2 py-1 text-xs ${
        changed ? 'border-blue-200 bg-blue-50 text-gray-900' : 'border-gray-200 bg-gray-50 text-gray-600'
      }`}
    >
      {text}
    </p>
  );
}
