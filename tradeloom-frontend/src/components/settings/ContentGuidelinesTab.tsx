'use client';

import React, { useEffect, useState } from 'react';
import { CONTENT_GUIDELINES_MAX_LENGTH } from '@tradeloom/contracts';
import { contentGuidelinesApi } from '@/lib/api';
import type { SaveContentGuidelinesData } from '@/types';
import { Button, Card, CardHeader } from '@/components/ui';

const inputClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm disabled:bg-gray-50 disabled:text-gray-600';

/**
 * The shop's rules for the content agent: it reads them before drafting, and drafts
 * whose SEO texts are longer than the limits carry a warning. Admins edit them.
 */
export function ContentGuidelinesTab({
  getToken,
  canEdit,
}: {
  getToken: () => string | null;
  canEdit: boolean;
}) {
  const [form, setForm] = useState<SaveContentGuidelinesData>({ text: '', seoTitleMax: 70, seoDescriptionMax: 160 });
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    contentGuidelinesApi
      .get(token)
      .then((data) => {
        if (cancelled) return;
        setForm({ text: data.text, seoTitleMax: data.seoTitleMax, seoDescriptionMax: data.seoDescriptionMax });
        setUpdatedAt(data.updatedAt);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setMessage({ type: 'error', text: err instanceof Error ? err.message : 'The guidelines could not be loaded' });
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;
    setIsSaving(true);
    setMessage({ type: '', text: '' });
    try {
      const saved = await contentGuidelinesApi.save(token, form);
      setUpdatedAt(saved.updatedAt);
      setMessage({ type: 'success', text: 'Guidelines saved' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'The guidelines could not be saved' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Content guidelines"
        description="How the content agent writes for this shop: which pages to create, where they go, tone and language. The agent reads them before every change set."
      />

      {message.text && (
        <div
          className={`mb-4 px-4 py-3 rounded-lg text-sm ${
            message.type === 'success'
              ? 'bg-green-50 text-green-700 border border-green-200'
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}
        >
          {message.text}
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="content-guidelines-tab-guidelines" className="block text-sm font-medium text-gray-700 mb-1">Guidelines</label>
            <textarea id="content-guidelines-tab-guidelines"
              rows={18}
              maxLength={CONTENT_GUIDELINES_MAX_LENGTH}
              value={form.text}
              disabled={!canEdit}
              onChange={(e) => setForm({ ...form, text: e.target.value })}
              placeholder="e.g. Every device has one main page per group, in the menu…"
              className={`${inputClass} font-mono`}
            />
            <p className="mt-1 text-xs text-gray-500">
              {form.text.length.toLocaleString()} / {CONTENT_GUIDELINES_MAX_LENGTH.toLocaleString()} characters
              {updatedAt ? ` · saved ${new Date(updatedAt).toLocaleString()}` : ' · not saved yet'}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 max-w-md">
            <div>
              <label htmlFor="content-guidelines-tab-seo-title-max-characters" className="block text-sm font-medium text-gray-700 mb-1">SEO title, max characters</label>
              <input id="content-guidelines-tab-seo-title-max-characters"
                type="number"
                required
                min={10}
                max={300}
                value={form.seoTitleMax}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, seoTitleMax: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="content-guidelines-tab-seo-description-max-characters" className="block text-sm font-medium text-gray-700 mb-1">SEO description, max characters</label>
              <input id="content-guidelines-tab-seo-description-max-characters"
                type="number"
                required
                min={10}
                max={1000}
                value={form.seoDescriptionMax}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, seoDescriptionMax: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
          </div>
          {canEdit ? (
            <div className="pt-2">
              <Button type="submit" isLoading={isSaving}>
                Save guidelines
              </Button>
            </div>
          ) : (
            <p className="text-sm text-gray-500">Only admins change the guidelines.</p>
          )}
        </form>
      )}
    </Card>
  );
}
