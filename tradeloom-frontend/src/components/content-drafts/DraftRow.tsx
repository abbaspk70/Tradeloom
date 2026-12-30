'use client';

import { useTranslations } from 'use-intl';
import type { ContentChangeSet, ContentDraft } from '@/types';
import { DraftChangesEditor } from './DraftChangesEditor';
import { ruleText } from './draft-groups';
import { draftText } from '@/lib/api/error-text';

type SetStatus = ContentChangeSet['status'];
type DraftStatus = ContentDraft['status'];

const SET_STATUS_CLASS: Record<SetStatus, string> = {
  pending: 'bg-blue-50 text-blue-700',
  applying: 'bg-yellow-50 text-yellow-700',
  applied: 'bg-green-50 text-green-700',
  failed: 'bg-red-50 text-red-700',
  rejected: 'bg-gray-100 text-gray-600',
};

const DRAFT_STATUS_CLASS: Record<DraftStatus, string> = {
  pending: 'bg-blue-50 text-blue-700',
  excluded: 'bg-gray-100 text-gray-600',
  applied: 'bg-green-50 text-green-700',
  queued: 'bg-green-50 text-green-700',
  stale: 'bg-yellow-50 text-yellow-700',
  failed: 'bg-red-50 text-red-700',
};

/** A field's name (drafts.pages.fields), else the field's own key */
function useFieldLabel(): (field: string) => string {
  const t = useTranslations('drafts.pages.fields');
  return (field) => (t.has(field as never) ? t(field as never) : field);
}

export function StatusBadge({ label, className }: { label: string; className: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs whitespace-nowrap ${className}`}>{label}</span>;
}

/** A change set's status, in the reader's language */
export function SetStatusBadge({ status }: { status: SetStatus }) {
  const t = useTranslations('drafts.setStatus');
  return <StatusBadge label={t(status)} className={SET_STATUS_CLASS[status]} />;
}

/** A draft's status, in the reader's language */
export function DraftStatusBadge({ status }: { status: DraftStatus }) {
  const t = useTranslations('drafts.draftStatus');
  return <StatusBadge label={t(status)} className={DRAFT_STATUS_CLASS[status]} />;
}

/**
 * A value as text: the agent's texts are shown as they are, never rendered as HTML;
 * an id the set's view names (parent, entity, page group, page type) by its name.
 */
function show(value: unknown, names: Record<string, string>, yesNo: { yes: string; no: string }): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? yesNo.yes : yesNo.no;
  if (typeof value === 'string') return names[value] ?? value;
  return JSON.stringify(value);
}

function FieldRows({
  rows,
  names,
}: {
  rows: { field: string; current?: unknown; value: unknown }[];
  names: Record<string, string>;
}) {
  const t = useTranslations('drafts.pages');
  const tk = useTranslations('catalog');
  const label = useFieldLabel();
  const yesNo = { yes: tk('yes'), no: tk('no') };
  const withCurrent = rows.some((row) => 'current' in row);
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-gray-500 border-b border-gray-200">
          <th className="py-1 pr-4 font-medium w-40">{t('field')}</th>
          {withCurrent && <th className="py-1 pr-4 font-medium">{t('now')}</th>}
          <th className="py-1 font-medium">{withCurrent ? t('after') : t('value')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.field} className="border-b border-gray-100 align-top">
            <td className="py-1 pr-4 text-gray-600">{label(row.field)}</td>
            {withCurrent && (
              <td className="py-1 pr-4 text-gray-500 whitespace-pre-wrap break-words max-w-md">{show(row.current, names, yesNo)}</td>
            )}
            <td className="py-1 text-gray-900 whitespace-pre-wrap break-words max-w-md">{show(row.value, names, yesNo)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DraftBody({ draft }: { draft: ContentDraft }) {
  const t = useTranslations('drafts.pages');
  const { payload, view } = draft;
  const path = view.parentPath.length > 0 ? view.parentPath.join(' › ') : t('topLevel');
  switch (payload.action) {
    case 'createNode': {
      return (
        <div className="space-y-2">
          <p className="text-sm text-gray-600">{t('under', { path })}</p>
          <FieldRows
            rows={Object.entries(payload.node)
              .filter(([field, value]) => field !== 'parentId' && value !== undefined)
              .map(([field, value]) => ({ field, value }))}
            names={view.names}
          />
        </div>
      );
    }
    case 'updateNode':
      return (
        <div className="space-y-2">
          <p className="text-sm text-gray-600">
            {view.pageName} <span className="text-gray-500">({path})</span>
          </p>
          <FieldRows
            rows={Object.entries(payload.changes)
              .filter(([, value]) => value !== undefined)
              .map(([field, value]) => ({ field, current: view.current[field], value }))}
            names={view.names}
          />
        </div>
      );
    case 'reorderNodes':
      return (
        <div className="space-y-2">
          <p className="text-sm text-gray-600">{t('pagesUnder', { path })}</p>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="font-medium text-gray-500 mb-1">{t('now')}</p>
              <ol className="list-decimal list-inside text-gray-600">
                {view.before.map((name, index) => (
                  <li key={index}>{name}</li>
                ))}
              </ol>
            </div>
            <div>
              <p className="font-medium text-gray-500 mb-1">{t('after')}</p>
              <ol className="list-decimal list-inside text-gray-900">
                {view.after.map((name, index) => (
                  <li key={index}>{name}</li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      );
    case 'setCollectionRule':
      return (
        <div className="space-y-1 text-sm">
          <p className="text-gray-600">
            {t('matching', { provider: payload.provider, policy: payload.matchPolicy })}
          </p>
          <ul className="list-disc list-inside text-gray-900">
            {payload.rules.map((rule, index) => (
              <li key={index}>
                {rule.column} {rule.relation} <span className="font-mono">{rule.condition}</span>
              </li>
            ))}
          </ul>
        </div>
      );
  }
}

/** The draft's line: what it is and where, without opening it. */
function useHeadline(draft: ContentDraft): { name: string; detail: string } {
  const t = useTranslations('drafts.pages');
  const label = useFieldLabel();
  const ruleWords = useRuleWords();
  const { payload, view } = draft;
  const path = view.parentPath.length > 0 ? view.parentPath.join(' › ') : t('topLevel');
  switch (payload.action) {
    case 'createNode':
      return { name: payload.node.name, detail: t('underShort', { path }) };
    case 'updateNode': {
      const fields = Object.keys(payload.changes).map(label);
      return { name: view.pageName ?? payload.nodeId, detail: fields.join(', ') };
    }
    case 'reorderNodes':
      return { name: t('pagesUnderName', { path }), detail: t('pageCount', { count: view.after.length }) };
    case 'setCollectionRule':
      return { name: view.pageName ?? payload.nodeId, detail: ruleText(payload, ruleWords) };
  }
}

/** "and" and "or" between a collection rule's conditions */
function useRuleWords() {
  const t = useTranslations('drafts.pages');
  return { and: t('ruleAnd'), or: t('ruleOr') };
}

/** Editing one draft: the page keeps which draft is open for editing */
export interface DraftEdit {
  editing: boolean;
  start: () => void;
  cancel: () => void;
  save: (changes: Record<string, unknown>) => Promise<void>;
}

/**
 * One draft of a change set in one line (number, name, where, warnings, outcome),
 * opening to what it changes. A page's collection rules from the same set are shown
 * on its line, so page and rule are checked together.
 */
export function DraftRow({
  draft,
  index,
  rules,
  open,
  onOpenChange,
  selectable,
  included,
  onToggle,
  edit,
}: {
  draft: ContentDraft;
  index: number;
  rules: ContentDraft[];
  open: boolean;
  onOpenChange: () => void;
  selectable: boolean;
  included: boolean;
  onToggle: () => void;
  /** Admins on a pending set: a page change can be edited before approving */
  edit?: DraftEdit;
}) {
  const t = useTranslations('drafts');
  const ruleWords = useRuleWords();
  const fieldLabel = useFieldLabel();
  const { name, detail } = useHeadline(draft);
  return (
    <div className={included ? '' : 'opacity-60'}>
      <div className="flex items-start gap-3 px-4 py-2">
        {selectable && (
          <input
            type="checkbox"
            className="mt-1"
            checked={included}
            onChange={onToggle}
            aria-label={t('set.include', { name })}
          />
        )}
        <button type="button" onClick={onOpenChange} className="flex-1 min-w-0 text-left" aria-expanded={open}>
          <span className="flex items-baseline gap-2">
            <span className="text-xs text-gray-500 w-6 shrink-0 text-right">{index + 1}</span>
            <span className="text-gray-500 text-xs">{open ? '▾' : '▸'}</span>
            <span className="font-medium text-gray-900">{name}</span>
            <span className="text-sm text-gray-500 break-words min-w-0">{detail}</span>
          </span>
          {rules.map((rule) =>
            rule.payload.action === 'setCollectionRule' ? (
              <span key={rule.id} className="block pl-14 text-xs text-gray-500">
                {t('pages.ruleLine', { number: rule.position + 1, rule: ruleText(rule.payload, ruleWords) })}
              </span>
            ) : null,
          )}
        </button>
        {draft.warnings.length > 0 && (
          <StatusBadge label={t('set.warnings', { count: draft.warnings.length })} className="bg-yellow-50 text-yellow-800" />
        )}
        <DraftStatusBadge status={draft.status} />
      </div>
      {open && (
        <div className="px-4 pb-4 pl-16 space-y-3">
          {draft.key && <p className="text-xs text-gray-500 font-mono">draft:{draft.key}</p>}
          {edit?.editing && draft.payload.action === 'updateNode' ? (
            <DraftChangesEditor
              changes={draft.payload.changes}
              current={draft.view.current}
              label={fieldLabel}
              onSave={edit.save}
              onCancel={edit.cancel}
            />
          ) : (
            <>
              <DraftBody draft={draft} />
              {edit && draft.payload.action === 'updateNode' && (
                <button type="button" className="text-sm text-blue-700 hover:underline" onClick={edit.start}>
                  {t('set.editDraft')}
                </button>
              )}
            </>
          )}
        </div>
      )}
      {draft.warnings.length > 0 && (
        <ul className="mx-4 mb-2 ml-16 rounded bg-yellow-50 border border-yellow-200 px-3 py-2 text-sm text-yellow-800 list-disc list-inside">
          {draft.warnings.map((warning) => (
            <li key={warning}>{draftText(warning)}</li>
          ))}
        </ul>
      )}
      {draft.error && (
        <p className="mx-4 mb-2 ml-16 rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
          {draftText(draft.error)}
        </p>
      )}
    </div>
  );
}
