'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/legacy';
import { fromEditFields, toEditFields, type EditField } from './draft-edit';

const INPUT = 'w-full rounded border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none';

/**
 * Edits a draft's changes before approval: each drafted field with its value now
 * shown above, a field can be dropped from the draft (one must stay). Saving
 * replaces the draft whole; the parent sends it and shows the set as returned.
 */
export function DraftChangesEditor({
  changes,
  current,
  label,
  onSave,
  onCancel,
}: {
  changes: Record<string, unknown>;
  current: Record<string, unknown>;
  /** A field's name on the screen */
  label: (field: string) => string;
  /** Rejects with the message to show when the server refuses the edit */
  onSave: (changes: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations('drafts.editor');
  const tc = useTranslations('common');
  const tk = useTranslations('catalog');
  const [fields, setFields] = useState<EditField[]>(() => toEditFields(changes));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (field: string, patch: Partial<EditField>) =>
    setFields((list) => list.map((item) => (item.field === field ? { ...item, ...patch } : item)));

  const save = async () => {
    const result = fromEditFields(fields);
    if (result.error !== null) {
      setError(t(result.error.key, { field: label(result.error.field) }));
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(result.changes);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded border border-blue-200 bg-blue-50/40 p-3">
      {fields.map((item) => {
        const fieldLabel = label(item.field);
        const now = current[item.field];
        return (
          <div key={item.field} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={`edit-${item.field}`} className="text-sm font-medium text-gray-700">
                {fieldLabel}
              </label>
              <button
                type="button"
                className="text-xs text-gray-500 hover:text-red-700 disabled:opacity-40 disabled:hover:text-gray-500"
                disabled={fields.length === 1}
                onClick={() => setFields((list) => list.filter((other) => other.field !== item.field))}
                title={fields.length === 1 ? t('oneField') : undefined}
              >
                {t('dontChange')}
              </button>
            </div>
            <p className="text-xs text-gray-500 whitespace-pre-wrap break-words">
              {t('now', {
                value:
                  now === null || now === undefined || now === ''
                    ? '—'
                    : typeof now === 'boolean'
                      ? tk(now ? 'yes' : 'no')
                      : typeof now === 'object'
                      ? JSON.stringify(now)
                      : String(now),
              })}
            </p>
            {item.kind === 'boolean' ? (
              <input
                id={`edit-${item.field}`}
                type="checkbox"
                checked={item.checked}
                onChange={(event) => update(item.field, { checked: event.target.checked })}
              />
            ) : item.kind === 'longText' || item.kind === 'json' ? (
              <textarea
                id={`edit-${item.field}`}
                className={`${INPUT} ${item.kind === 'json' ? 'font-mono' : ''}`}
                rows={item.kind === 'json' || item.field === 'descriptionHtml' ? 8 : 3}
                value={item.text}
                onChange={(event) => update(item.field, { text: event.target.value })}
              />
            ) : (
              <input
                id={`edit-${item.field}`}
                className={INPUT}
                inputMode={item.kind === 'number' ? 'decimal' : undefined}
                value={item.text}
                onChange={(event) => update(item.field, { text: event.target.value })}
              />
            )}
            {(item.kind === 'text' || item.kind === 'longText') && (
              <p className="text-right text-xs text-gray-500">{t('characters', { count: item.text.length })}</p>
            )}
          </div>
        );
      })}
      {error && <p className="rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <Button onClick={() => void save()} isLoading={saving} disabled={saving}>
          {t('save')}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          {tc('cancel')}
        </Button>
      </div>
    </div>
  );
}
