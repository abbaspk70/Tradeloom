'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';
import { ApiError, entityDraftApi } from '@/lib/api';
import type { EntityChangeSet, EntityDraft } from '@/types';
import { Button, Card, PageHeader, Thumbnail } from '@/components/legacy';
import { DraftStatusBadge, SetStatusBadge } from '@/components/content-drafts/DraftRow';
import { draftText } from '@/lib/api/error-text';

/**
 * One entity change set: new entities, each with where it goes, its type, image and
 * attribute values (new values marked), and new images of existing entities (now →
 * drafted). Admins untick drafts to leave them out and approve or reject; the entities
 * are created or changed and synced on approval.
 */
export default function EntityChangeSetPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('drafts');
  const tc = useTranslations('common');
  const localeTag = useLocaleTag();
  const when = (iso: string) => new Date(iso).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE });
  const { user, getToken } = useAuth();
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const [changeSet, setChangeSet] = useState<EntityChangeSet | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    entityDraftApi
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
        ? t('entities.confirmApprove', { included, total: changeSet.drafts.length })
        : t('entities.confirmReject');
    if (!window.confirm(question)) return;
    setBusy(action);
    setError('');
    try {
      const decided =
        action === 'approve'
          ? await entityDraftApi.approve(token, changeSet.id, [...excluded], changeSet.updatedAt)
          : await entityDraftApi.reject(token, changeSet.id);
      setChangeSet(decided);
      setExcluded(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('set.decideFailed', { action }));
      // Drafts were added or replaced meanwhile: show the set as it is now
      if (err instanceof ApiError && err.status === 409) {
        setChangeSet(await entityDraftApi.getOne(token, changeSet.id).catch(() => changeSet));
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
        <Link href="/content-drafts?kind=entities" className="text-sm text-blue-700 hover:underline">
          {t('set.back')}
        </Link>
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      </div>
    );
  }

  const isPending = changeSet.status === 'pending';
  const canDecide = isPending && isAdmin;
  const warned = changeSet.drafts.filter((draft) => draft.warnings.length > 0);
  const creates = changeSet.drafts.filter((draft) => draft.payload.action === 'createEntity').length;
  const updates = changeSet.drafts.length - creates;
  const newValues = changeSet.drafts.reduce(
    (count, draft) =>
      count + draft.view.attributes.reduce((sum, attribute) => sum + attribute.values.filter((v) => v.isNew).length, 0),
    0,
  );

  return (
    <div className="space-y-6">
      <Link href="/content-drafts?kind=entities" className="text-sm text-blue-700 hover:underline">
        {t('set.back')}
      </Link>
      <PageHeader
        title={changeSet.title}
        description={[
          t('entities.kind'), t('set.drafted', { date: when(changeSet.createdAt) }),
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
            creates > 0 && t('entities.created', { count: creates }),
            updates > 0 && t('entities.changed', { count: updates }),
            newValues > 0 && t('entities.newValues', { count: newValues }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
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
                  {draft.position + 1}. {draft.view.name}: {draft.warnings.join('; ')}
                </li>
              ))}
              {warned.length > 20 && <li>{t('set.andMore', { count: warned.length - 20 })}</li>}
            </ul>
          </div>
        )}
        {isPending && (
          <p className="mt-3 text-xs text-gray-500">
            {t('set.orderOnly')}
            {canDecide && ` · ${t('set.untick')}`}
            {!isAdmin && ` · ${t('set.onlyAdmins')}`}
            {creates > 0 && ` · ${t('entities.newLater')}`}
            {updates > 0 && ` · ${t('entities.editedSkipped')}`}
          </p>
        )}
      </Card>

      <section className="rounded-lg border border-gray-200 bg-white overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b border-gray-100">
              {canDecide && <th className="py-2 pl-4 w-8" />}
              <th className="py-2 px-4 font-medium w-10">#</th>
              <th className="py-2 pr-4 font-medium">{t('entities.entity')}</th>
              <th className="py-2 pr-4 font-medium">{t('entities.under')}</th>
              <th className="py-2 pr-4 font-medium">{t('entities.type')}</th>
              <th className="py-2 pr-4 font-medium">{t('entities.attributes')}</th>
              <th className="py-2 pr-4 font-medium">{t('set.status')}</th>
            </tr>
          </thead>
          <tbody>
            {changeSet.drafts.map((draft) => (
              <EntityDraftRow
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

/** One draft; agent texts are shown as text, never rendered as HTML */
function EntityDraftRow(props: {
  draft: EntityDraft;
  canDecide: boolean;
  included: boolean;
  onToggle: () => void;
}) {
  return props.draft.payload.action === 'updateEntity' ? (
    <EntityChangeRow {...props} />
  ) : (
    <NewEntityRow {...props} />
  );
}

/** The include box, number, status and error every row shows */
function DraftCells({
  draft,
  canDecide,
  included,
  onToggle,
  children,
}: {
  draft: EntityDraft;
  canDecide: boolean;
  included: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations('drafts');
  return (
    <tr className={`border-b border-gray-100 align-top ${included ? '' : 'opacity-50'}`}>
      {canDecide && (
        <td className="py-2 pl-4">
          <input
            type="checkbox"
            checked={included}
            onChange={onToggle}
            aria-label={t('set.includeDraft', { number: draft.position + 1 })}
          />
        </td>
      )}
      <td className="py-2 px-4 text-gray-500">{draft.position + 1}</td>
      {children}
      <td className="py-2 pr-4">
        <DraftStatusBadge status={draft.status} />
        {draft.error && <p className="mt-1 text-xs text-red-700">{draftText(draft.error)}</p>}
      </td>
    </tr>
  );
}

function Warnings({ warnings }: { warnings: string[] }) {
  return (
    <>
      {warnings.map((warning) => (
        <p key={warning} className="mt-1 text-yellow-700">
          ⚠ {draftText(warning)}
        </p>
      ))}
    </>
  );
}

function Picture({ src, alt }: { src: string | null | undefined; alt: string }) {
  const t = useTranslations('drafts.entities');
  return src ? (
    <Thumbnail src={src} alt={alt} size={40} />
  ) : (
    <span className="inline-block w-10 h-10 rounded bg-gray-100" role="img" aria-label={t('noImage')} />
  );
}

/**
 * An existing entity's image, alt text and attribute values: now → drafted (a field or
 * attribute not drafted stays)
 */
function EntityChangeRow(props: { draft: EntityDraft; canDecide: boolean; included: boolean; onToggle: () => void }) {
  const t = useTranslations('drafts.entities');
  const { draft } = props;
  if (draft.payload.action !== 'updateEntity') return null;
  const { changes } = draft.payload;
  const now = draft.view.current;
  const image = changes.image ?? now?.image;
  const altText = changes.imageAltText !== undefined ? changes.imageAltText : now?.imageAltText;
  const changesImage = changes.image !== undefined || changes.imageAltText !== undefined;
  const changesAttributes = draft.view.attributes.length > 0;
  const kinds = changesImage && changesAttributes ? 'both' : changesImage ? 'image' : 'attributes';
  return (
    <DraftCells {...props}>
      <td className="py-2 pr-4">
        <p className="font-medium text-gray-900">{draft.view.name}</p>
        <p className="text-xs text-gray-500">
          {draft.view.slug} · {t('changeKinds', { kinds })}
        </p>
        {changesImage && (
          <div className="mt-2 flex items-center gap-2">
            <Picture src={now?.image} alt={now?.imageAltText || draft.view.name} />
            <span className="text-gray-500" aria-hidden>
              →
            </span>
            <Picture src={image} alt={altText || draft.view.name} />
          </div>
        )}
        {changes.imageAltText !== undefined && (
          <p className="mt-1 text-xs text-gray-500">
            {t('altChange', { before: now?.imageAltText || t('theName'), after: altText || t('theName') })}
          </p>
        )}
        <Warnings warnings={draft.warnings} />
      </td>
      <td className="py-2 pr-4 text-gray-700">{draft.view.parentPath.join(' › ') || '—'}</td>
      <td className="py-2 pr-4 text-gray-700">{draft.view.entityTypeLabel ?? '—'}</td>
      <td className="py-2 pr-4">
        {draft.view.attributes.length === 0 ? (
          <span className="text-gray-500">—</span>
        ) : (
          <dl className="space-y-1">
            {draft.view.attributes.map((attribute) => {
              const labelsNow = now?.attributes.find((row) => row.key === attribute.key)?.labels ?? [];
              return (
                <div key={attribute.key} className="flex flex-wrap gap-x-2">
                  <dt className="text-gray-500">{attribute.name}</dt>
                  <dd className="text-gray-900">
                    <span className="text-gray-500">{labelsNow.join(', ') || t('none')}</span>
                    <span className="mx-1 text-gray-500" aria-hidden>
                      →
                    </span>
                    <AttributeValues values={attribute.values} />
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </td>
    </DraftCells>
  );
}

/** Drafted value labels, the ones the attribute does not have yet marked new */
function AttributeValues({ values }: { values: EntityDraft['view']['attributes'][number]['values'] }) {
  const t = useTranslations('drafts.entities');
  if (values.length === 0) return <span>{t('none')}</span>;
  return (
    <>
      {values.map((value, index) => (
        <span key={value.label}>
          {index > 0 && ', '}
          {value.label}
          {value.isNew && <span className="ml-1 text-xs text-blue-700">{t('new')}</span>}
        </span>
      ))}
    </>
  );
}

function NewEntityRow(props: { draft: EntityDraft; canDecide: boolean; included: boolean; onToggle: () => void }) {
  const t = useTranslations('drafts.entities');
  const { draft } = props;
  if (draft.payload.action !== 'createEntity') return null;
  const { entity } = draft.payload;
  return (
    <DraftCells {...props}>
      <td className="py-2 pr-4">
        <div className="flex items-start gap-3">
          <Picture src={entity.image} alt={entity.imageAltText || entity.name} />
          <div>
            <p className="font-medium text-gray-900">{entity.name}</p>
            <p className="text-xs text-gray-500">{draft.view.slug}</p>
            {entity.imageAltText && <p className="text-xs text-gray-500">{t('altText', { text: entity.imageAltText })}</p>}
          </div>
        </div>
        <Warnings warnings={draft.warnings} />
      </td>
      <td className="py-2 pr-4 text-gray-700">{draft.view.parentPath.join(' › ') || '—'}</td>
      <td className="py-2 pr-4 text-gray-700">{draft.view.entityTypeLabel ?? '—'}</td>
      <td className="py-2 pr-4">
        {draft.view.attributes.length === 0 ? (
          <span className="text-gray-500">—</span>
        ) : (
          <dl className="space-y-1">
            {draft.view.attributes.map((attribute) => (
              <div key={attribute.key} className="flex flex-wrap gap-x-2">
                <dt className="text-gray-500">{attribute.name}</dt>
                <dd className="text-gray-900">
                  <AttributeValues values={attribute.values} />
                </dd>
              </div>
            ))}
          </dl>
        )}
      </td>
    </DraftCells>
  );
}
