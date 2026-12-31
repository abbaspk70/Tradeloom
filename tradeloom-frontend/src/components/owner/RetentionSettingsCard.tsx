'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { ownerApi } from '@/lib/api';
import type { RetentionSettings } from '@/types';
import { Card } from '@/components/legacy';
import {
  RETENTION_FIELDS,
  deletionText,
  retentionForm,
  retentionFromForm,
  type RetentionForm,
} from './retention-form';

const inputClass = 'mt-1 block w-28 rounded-md border border-gray-300 px-3 py-2 text-sm';

/**
 * How long Tradeloom keeps rejected signups, ended shops and trade-in customers' details
 * (docs/design/personal-data.md), and the shops the periods will delete in the next 30 days.
 * A saved change counts after 24 hours, so what it deletes shows here first.
 */
export function RetentionSettingsCard() {
  const { getToken } = useAuth();
  const [settings, setSettings] = useState<RetentionSettings | null>(null);
  const [form, setForm] = useState<RetentionForm | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    ownerApi
      .getRetentionSettings(token)
      .then((loaded) => {
        if (cancelled) return;
        setSettings(loaded);
        setForm(retentionForm(loaded));
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setMessage({ ok: false, text: err instanceof Error ? err.message : 'The periods could not be loaded' });
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  const save = async () => {
    const token = getToken();
    if (!token || !form) return;
    const parsed = retentionFromForm(form);
    if ('error' in parsed) {
      setMessage({ ok: false, text: parsed.error });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const saved = await ownerApi.saveRetentionSettings(token, parsed.data);
      setSettings(saved);
      setForm(retentionForm(saved));
      setMessage({ ok: true, text: 'Saved. The new periods count from 24 hours after saving.' });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'The periods could not be saved' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h2 className="text-base font-semibold text-gray-900">Data retention</h2>
      <p className="mt-1 text-sm text-gray-600">
        How long {BRAND_NAME} keeps data no one needs any more. Leave a field empty to keep it for good. A change
        counts 24 hours after saving, so the list below shows what it will delete before anything goes.
      </p>
      {!form || !settings ? (
        message ? (
          <p className="mt-3 text-sm text-red-700">{message.text}</p>
        ) : (
          <p className="mt-3 text-sm text-gray-500">Loading…</p>
        )
      ) : (
        <div className="mt-4 space-y-4 text-sm">
          <div className="grid gap-4 md:grid-cols-2">
            {RETENTION_FIELDS.map(({ field, label, unit, help, required }) => (
              <div key={field}>
                <label htmlFor={`retention-${field}`} className="text-gray-700">
                  {label}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={`retention-${field}`}
                    className={inputClass}
                    inputMode="numeric"
                    value={form[field]}
                    placeholder={required ? undefined : 'Never'}
                    aria-describedby={`retention-${field}-help`}
                    onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                  />
                  <span className="mt-1 text-gray-600">{unit}</span>
                </div>
                <p id={`retention-${field}-help`} className="mt-1 text-xs text-gray-600">
                  {help}
                </p>
              </div>
            ))}
          </div>
          {settings.takesEffectAt && (
            <p className="text-amber-800">
              The last change counts from{' '}
              {new Date(settings.takesEffectAt).toLocaleString('en-GB', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
              ; nothing is deleted or erased under it before then.
            </p>
          )}
          {message && <p className={message.ok ? 'text-green-700' : 'text-red-700'}>{message.text}</p>}
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Save periods
          </button>

          <div>
            <h3 className="font-medium text-gray-900">Shops deleted in the next 30 days</h3>
            {settings.upcoming.length === 0 ? (
              <p className="mt-1 text-gray-600">None.</p>
            ) : (
              <table className="mt-2 min-w-full">
                <thead>
                  <tr className="text-left text-gray-600 border-b border-gray-200">
                    <th className="py-1.5 pr-4 font-medium">Shop</th>
                    <th className="py-1.5 pr-4 font-medium">Why</th>
                    <th className="py-1.5 font-medium">Deleted</th>
                  </tr>
                </thead>
                <tbody>
                  {settings.upcoming.map((shop) => {
                    const text = deletionText(shop);
                    return (
                      <tr key={shop.tenantId} className="border-b border-gray-100">
                        <td className="py-1.5 pr-4 text-gray-900">{shop.name}</td>
                        <td className="py-1.5 pr-4 text-gray-700">{text.reason}</td>
                        <td className="py-1.5 text-gray-700">{text.when}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {settings.upcomingTotal > settings.upcoming.length && (
              <p className="mt-1 text-gray-600">
                And {settings.upcomingTotal - settings.upcoming.length} more.
              </p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
