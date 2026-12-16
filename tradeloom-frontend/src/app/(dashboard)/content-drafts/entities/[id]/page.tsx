'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, entityDraftApi } from '@/lib/api';
import type { EntityChangeSet, EntityDraft } from '@/types';
import { Button, Card, PageHeader, Thumbnail } from '@/components/ui';
import { DRAFT_STATUS, SET_STATUS, StatusBadge } from '@/components/content-drafts/DraftRow';

/**
 * One entity change set: new entities, each with where it goes, its type, image and
 * attribute values (new values marked), and new images of existing entities (now →
 * drafted). Admins untick drafts to leave them out and approve or reject; the entities
 * are created or changed and synced on approval.
 */
export default function EntityChangeSetPage() {
  const { id } = useParams<{ id: string }>();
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
        ? `Apply ${included} of ${changeSet.drafts.length} drafts? Entities are created or changed at once and sync to the store.`
        : 'Reject this change set? Nothing in it is created or changed.';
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
      setError(err instanceof Error ? err.message : `The change set could not be ${action}d`);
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

  if (isLoading) return <p className="text-sm text-gray-500">Loading…</p>;
  if (!changeSet) {
    return (
      <div className="space-y-4">
        <Link href="/content-drafts?kind=entities" className="text-sm text-blue-700 hover:underline">
          ← Drafts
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
        ← Drafts
      </Link>
      <PageHeader
        title={changeSet.title}
        description={`Entities · drafted ${new Date(changeSet.createdAt).toLocaleString()}${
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
        <p className="mt-3 text-sm font-medium text-gray-900">
          {[
            creates > 0 && `${creates} new ${creates === 1 ? 'entity' : 'entities'}`,
            updates > 0 && `${updates} ${updates === 1 ? 'entity' : 'entities'} changed`,
            newValues > 0 && `${newValues} new attribute ${newValues === 1 ? 'value' : 'values'}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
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
                  {draft.position + 1}. {draft.view.name}: {draft.warnings.join('; ')}
                </li>
              ))}
              {warned.length > 20 && <li>… and {warned.length - 20} more below</li>}
            </ul>
          </div>
        )}
        {isPending && (
          <p className="mt-3 text-xs text-gray-500">
            Numbers show the order they are applied in
            {canDecide && ' · untick a draft to leave it out'}
            {!isAdmin && ' · only admins approve'}
            {creates > 0 && " · new entities' pages and services are drafted once they exist"}
            {updates > 0 && ' · an entity edited after drafting is skipped'}
          </p>
        )}
      </Card>

      <section className="rounded-lg border border-gray-200 bg-white overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b border-gray-100">
              {canDecide && <th className="py-2 pl-4 w-8" />}
              <th className="py-2 px-4 font-medium w-10">#</th>
              <th className="py-2 pr-4 font-medium">Entity</th>
              <th className="py-2 pr-4 font-medium">Under</th>
              <th className="py-2 pr-4 font-medium">Type</th>
              <th className="py-2 pr-4 font-medium">Attributes</th>
              <th className="py-2 pr-4 font-medium">Status</th>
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
  return (
    <tr className={`border-b border-gray-100 align-top ${included ? '' : 'opacity-50'}`}>
      {canDecide && (
        <td className="py-2 pl-4">
          <input
            type="checkbox"
            checked={included}
            onChange={onToggle}
            aria-label={`Include draft ${draft.position + 1}`}
          />
        </td>
      )}
      <td className="py-2 px-4 text-gray-500">{draft.position + 1}</td>
      {children}
      <td className="py-2 pr-4">
        <StatusBadge {...DRAFT_STATUS[draft.status]} />
        {draft.error && <p className="mt-1 text-xs text-red-700">{draft.error}</p>}
      </td>
    </tr>
  );
}

function Warnings({ warnings }: { warnings: string[] }) {
  return (
    <>
      {warnings.map((warning) => (
        <p key={warning} className="mt-1 text-yellow-700">
          ⚠ {warning}
        </p>
      ))}
    </>
  );
}

function Picture({ src, alt }: { src: string | null | undefined; alt: string }) {
  return src ? (
    <Thumbnail src={src} alt={alt} size={40} />
  ) : (
    <span className="inline-block w-10 h-10 rounded bg-gray-100" aria-label="No image" />
  );
}

/**
 * An existing entity's image, alt text and attribute values: now → drafted (a field or
 * attribute not drafted stays)
 */
function EntityChangeRow(props: { draft: EntityDraft; canDecide: boolean; included: boolean; onToggle: () => void }) {
  const { draft } = props;
  if (draft.payload.action !== 'updateEntity') return null;
  const { changes } = draft.payload;
  const now = draft.view.current;
  const image = changes.image ?? now?.image;
  const altText = changes.imageAltText !== undefined ? changes.imageAltText : now?.imageAltText;
  const changesImage = changes.image !== undefined || changes.imageAltText !== undefined;
  const kinds = [changesImage && 'image', draft.view.attributes.length > 0 && 'attributes'].filter(Boolean);
  return (
    <DraftCells {...props}>
      <td className="py-2 pr-4">
        <p className="font-medium text-gray-900">{draft.view.name}</p>
        <p className="text-xs text-gray-500">
          {draft.view.slug} · {kinds.join(' and ')} change
        </p>
        {changesImage && (
          <div className="mt-2 flex items-center gap-2">
            <Picture src={now?.image} alt={now?.imageAltText || draft.view.name} />
            <span className="text-gray-400" aria-hidden>
              →
            </span>
            <Picture src={image} alt={altText || draft.view.name} />
          </div>
        )}
        {changes.imageAltText !== undefined && (
          <p className="mt-1 text-xs text-gray-500">
            Alt text: {now?.imageAltText || '(the name)'} → {altText || '(the name)'}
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
                    <span className="text-gray-500">{labelsNow.join(', ') || '(none)'}</span>
                    <span className="mx-1 text-gray-400" aria-hidden>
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
  if (values.length === 0) return <span>(none)</span>;
  return (
    <>
      {values.map((value, index) => (
        <span key={value.label}>
          {index > 0 && ', '}
          {value.label}
          {value.isNew && <span className="ml-1 text-xs text-blue-700">(new)</span>}
        </span>
      ))}
    </>
  );
}

function NewEntityRow(props: { draft: EntityDraft; canDecide: boolean; included: boolean; onToggle: () => void }) {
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
            {entity.imageAltText && <p className="text-xs text-gray-500">Alt text: {entity.imageAltText}</p>}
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
