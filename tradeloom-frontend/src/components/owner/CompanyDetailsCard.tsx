'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { companyApi, ownerApi } from '@/lib/api';
import { Button, Card } from '@/components/legacy';
import { companyChanged } from '@/components/company/use-company';
import { COMPANY_FIELDS, companyForm, companyFromForm, type CompanyForm } from './company-form';

const inputClass = 'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm';

/**
 * Tradeloom's own company details (docs/design/dashboard-redesign.md → Product values): shown
 * under the sign-in pages and the sidebar, on the signup page (terms, privacy) and in the footer
 * of Tradeloom's own emails. Public (GET /company); an empty field is left out everywhere.
 */
export function CompanyDetailsCard() {
  const { getToken } = useAuth();
  const [form, setForm] = useState<CompanyForm | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    companyApi
      .get()
      .then((profile) => {
        if (!cancelled) setForm(companyForm(profile));
      })
      .catch((err: unknown) => {
        if (!cancelled) setMessage({ ok: false, text: err instanceof Error ? err.message : 'The details could not be loaded' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async () => {
    const token = getToken();
    if (!token || !form) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await ownerApi.saveCompany(token, companyFromForm(form));
      companyChanged(saved);
      setForm(companyForm(saved));
      setMessage({ ok: true, text: 'Saved.' });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'The details could not be saved' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h2 className="text-base font-semibold text-gray-900">Company details</h2>
      <p className="mt-1 text-sm text-gray-600">
        {BRAND_NAME}&apos;s own company, shown to everyone: under the sign-in pages and the sidebar, on the signup page
        and in the footer of our own emails. Leave a field empty until it is known; it is then left out.
      </p>
      {!form ? (
        !message && <p className="mt-4 text-sm text-gray-500">Loading…</p>
      ) : (
        <form
          className="mt-4 grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {COMPANY_FIELDS.map((item) => (
            <div key={item.field} className={'multiline' in item ? 'sm:col-span-2' : undefined}>
              <label htmlFor={`company-${item.field}`} className="text-sm text-gray-700">
                {item.label}
              </label>
              {'multiline' in item ? (
                <textarea
                  id={`company-${item.field}`}
                  rows={3}
                  className={inputClass}
                  value={form[item.field]}
                  onChange={(e) => setForm({ ...form, [item.field]: e.target.value })}
                  aria-describedby={item.help ? `company-${item.field}-help` : undefined}
                />
              ) : (
                <input
                  id={`company-${item.field}`}
                  className={inputClass}
                  value={form[item.field]}
                  onChange={(e) => setForm({ ...form, [item.field]: e.target.value })}
                  aria-describedby={item.help ? `company-${item.field}-help` : undefined}
                />
              )}
              {item.help && (
                <p id={`company-${item.field}-help`} className="mt-1 text-xs text-gray-500">
                  {item.help}
                </p>
              )}
            </div>
          ))}
          <div className="sm:col-span-2 flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      )}
      {message && (
        <p role="status" className={`mt-3 text-sm ${message.ok ? 'text-green-700' : 'text-red-700'}`}>
          {message.text}
        </p>
      )}
    </Card>
  );
}
