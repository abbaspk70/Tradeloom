'use client';

import type { ContentChangeSet, ContentDraft } from '@/types';
import { DraftChangesEditor } from './DraftChangesEditor';
import { ruleText } from './draft-groups';

type SetStatus = ContentChangeSet['status'];
type DraftStatus = ContentDraft['status'];

export const SET_STATUS: Record<SetStatus, { label: string; className: string }> = {
  pending: { label: 'Waiting for approval', className: 'bg-blue-50 text-blue-700' },
  applying: { label: 'Applying', className: 'bg-yellow-50 text-yellow-700' },
  applied: { label: 'Applied', className: 'bg-green-50 text-green-700' },
  failed: { label: 'Stopped', className: 'bg-red-50 text-red-700' },
  rejected: { label: 'Rejected', className: 'bg-gray-100 text-gray-600' },
};

export const DRAFT_STATUS: Record<DraftStatus, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'bg-blue-50 text-blue-700' },
  excluded: { label: 'Left out', className: 'bg-gray-100 text-gray-600' },
  applied: { label: 'Applied', className: 'bg-green-50 text-green-700' },
  queued: { label: 'Sent to the store', className: 'bg-green-50 text-green-700' },
  stale: { label: 'Skipped: changed since drafted', className: 'bg-yellow-50 text-yellow-700' },
  failed: { label: 'Failed', className: 'bg-red-50 text-red-700' },
};

export const ACTION_LABEL: Record<ContentDraft['action'], string> = {
  createNode: 'New page',
  updateNode: 'Page change',
  reorderNodes: 'New order',
  setCollectionRule: 'Collection rule',
};

/** A section of a change set: its drafts of one kind */
export const ACTION_GROUP_LABEL: Record<ContentDraft['action'], string> = {
  createNode: 'New pages',
  updateNode: 'Page changes',
  reorderNodes: 'New orders',
  setCollectionRule: 'Collection rules',
};

const FIELD_LABEL: Record<string, string> = {
  name: 'Name',
  slug: 'Slug',
  title: 'Title',
  shortDescription: 'Short description',
  descriptionHtml: 'Description (HTML)',
  seoTitle: 'SEO title',
  seoDescription: 'SEO description',
  imageAltText: 'Image alt text',
  isActive: 'Active',
  isMenuItem: 'In the menu',
  isPrimary: 'Primary',
  parentId: 'Parent',
  entityId: 'Entity',
  nodeGroupId: 'Page group',
  nodeTypeId: 'Page type',
};

export function StatusBadge({ label, className }: { label: string; className: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs whitespace-nowrap ${className}`}>{label}</span>;
}

/**
 * A value as text: the agent's texts are shown as they are, never rendered as HTML;
 * an id the set's view names (parent, entity, page group, page type) by its name.
 */
function show(value: unknown, names: Record<string, string>): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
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
  const withCurrent = rows.some((row) => 'current' in row);
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-gray-500 border-b border-gray-200">
          <th className="py-1 pr-4 font-medium w-40">Field</th>
          {withCurrent && <th className="py-1 pr-4 font-medium">Now</th>}
          <th className="py-1 font-medium">{withCurrent ? 'After' : 'Value'}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.field} className="border-b border-gray-100 align-top">
            <td className="py-1 pr-4 text-gray-600">{FIELD_LABEL[row.field] ?? row.field}</td>
            {withCurrent && (
              <td className="py-1 pr-4 text-gray-500 whitespace-pre-wrap break-words max-w-md">{show(row.current, names)}</td>
            )}
            <td className="py-1 text-gray-900 whitespace-pre-wrap break-words max-w-md">{show(row.value, names)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DraftBody({ draft }: { draft: ContentDraft }) {
  const { payload, view } = draft;
  const path = view.parentPath.length > 0 ? view.parentPath.join(' › ') : 'Top level';
  switch (payload.action) {
    case 'createNode': {
      return (
        <div className="space-y-2">
          <p className="text-sm text-gray-600">Under: {path}</p>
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
            {view.pageName} <span className="text-gray-400">({path})</span>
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
          <p className="text-sm text-gray-600">Pages under: {path}</p>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="font-medium text-gray-500 mb-1">Now</p>
              <ol className="list-decimal list-inside text-gray-600">
                {view.before.map((name, index) => (
                  <li key={index}>{name}</li>
                ))}
              </ol>
            </div>
            <div>
              <p className="font-medium text-gray-500 mb-1">After</p>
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
            {payload.provider} · products matching {payload.matchPolicy === 'all' ? 'all' : 'any'} of:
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
function headline(draft: ContentDraft): { name: string; detail: string } {
  const { payload, view } = draft;
  const path = view.parentPath.length > 0 ? view.parentPath.join(' › ') : 'Top level';
  switch (payload.action) {
    case 'createNode':
      return { name: payload.node.name, detail: `under ${path}` };
    case 'updateNode': {
      const fields = Object.keys(payload.changes).map((field) => FIELD_LABEL[field] ?? field);
      return { name: view.pageName ?? payload.nodeId, detail: fields.join(', ') };
    }
    case 'reorderNodes':
      return { name: `Pages under ${path}`, detail: `${view.after.length} pages` };
    case 'setCollectionRule':
      return { name: view.pageName ?? payload.nodeId, detail: ruleText(payload) };
  }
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
  const status = DRAFT_STATUS[draft.status];
  const { name, detail } = headline(draft);
  return (
    <div className={included ? '' : 'opacity-60'}>
      <div className="flex items-start gap-3 px-4 py-2">
        {selectable && (
          <input
            type="checkbox"
            className="mt-1"
            checked={included}
            onChange={onToggle}
            aria-label={`Include ${name}`}
          />
        )}
        <button type="button" onClick={onOpenChange} className="flex-1 min-w-0 text-left" aria-expanded={open}>
          <span className="flex items-baseline gap-2">
            <span className="text-xs text-gray-400 w-6 shrink-0 text-right">{index + 1}</span>
            <span className="text-gray-400 text-xs">{open ? '▾' : '▸'}</span>
            <span className="font-medium text-gray-900">{name}</span>
            <span className="text-sm text-gray-500 break-words min-w-0">{detail}</span>
          </span>
          {rules.map((rule) =>
            rule.payload.action === 'setCollectionRule' ? (
              <span key={rule.id} className="block pl-14 text-xs text-gray-500">
                Collection rule #{rule.position + 1}: {ruleText(rule.payload)}
              </span>
            ) : null,
          )}
        </button>
        {draft.warnings.length > 0 && (
          <StatusBadge
            label={`${draft.warnings.length} ${draft.warnings.length === 1 ? 'warning' : 'warnings'}`}
            className="bg-yellow-50 text-yellow-800"
          />
        )}
        <StatusBadge {...status} />
      </div>
      {open && (
        <div className="px-4 pb-4 pl-16 space-y-3">
          {draft.key && <p className="text-xs text-gray-400 font-mono">draft:{draft.key}</p>}
          {edit?.editing && draft.payload.action === 'updateNode' ? (
            <DraftChangesEditor
              changes={draft.payload.changes}
              current={draft.view.current}
              labels={FIELD_LABEL}
              onSave={edit.save}
              onCancel={edit.cancel}
            />
          ) : (
            <>
              <DraftBody draft={draft} />
              {edit && draft.payload.action === 'updateNode' && (
                <button type="button" className="text-sm text-blue-700 hover:underline" onClick={edit.start}>
                  Edit draft
                </button>
              )}
            </>
          )}
        </div>
      )}
      {draft.warnings.length > 0 && (
        <ul className="mx-4 mb-2 ml-16 rounded bg-yellow-50 border border-yellow-200 px-3 py-2 text-sm text-yellow-800 list-disc list-inside">
          {draft.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      {draft.error && (
        <p className="mx-4 mb-2 ml-16 rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
          {draft.error}
        </p>
      )}
    </div>
  );
}
