'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_CURRENCY, LOCALES } from '@tradeloom/contracts';
import { businessProfileApi, ApiError } from '@/lib/api';
import { Button, Card, CardHeader } from '@/components/ui';
import type { BusinessProfile, Locale } from '@/types';

const LOCALE_NAMES: Record<Locale, string> = {
  'sv-SE': 'Svenska',
  'en-GB': 'English',
};

const inputClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm';

/** The Business tab: loads the profile once, then the form owns its values. */
export function BusinessProfileTab({ getToken }: { getToken: () => string | null }) {
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    businessProfileApi
      .get(token)
      .then((result) => {
        if (!cancelled) setProfile(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load the business profile');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  if (isLoading) {
    return (
      <Card>
        <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
      </Card>
    );
  }
  if (error) {
    return (
      <Card>
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      </Card>
    );
  }
  return <BusinessProfileForm profile={profile} getToken={getToken} onSaved={setProfile} />;
}

function BusinessProfileForm({
  profile,
  getToken,
  onSaved,
}: {
  profile: BusinessProfile | null;
  getToken: () => string | null;
  onSaved: (profile: BusinessProfile) => void;
}) {
  const [formData, setFormData] = useState({
    name: profile?.name ?? '',
    website: profile?.website ?? '',
    email: profile?.email ?? '',
    phone: profile?.phone ?? '',
    bookingUrl: profile?.bookingUrl ?? '',
    locale: profile?.locale ?? LOCALES[0],
    currency: profile?.currency ?? DEFAULT_CURRENCY,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const set = (field: keyof typeof formData) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFormData({ ...formData, [field]: e.target.value });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;
    setIsSaving(true);
    setMessage({ type: '', text: '' });
    // An emptied field clears it
    const orNull = (value: string) => value.trim() || null;
    try {
      const saved = await businessProfileApi.save(token, {
        name: formData.name,
        website: orNull(formData.website),
        email: orNull(formData.email),
        phone: orNull(formData.phone),
        bookingUrl: orNull(formData.bookingUrl),
        locale: formData.locale,
        currency: formData.currency,
      });
      onSaved(saved);
      setMessage({ type: 'success', text: 'Business profile saved' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Failed to save the business profile' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Business"
        description="Your shop's name and contacts, and the language of the texts sent to your store (warranty, repair time, availability, prices)."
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

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="business-name" className="block text-sm font-medium text-gray-700 mb-1">
            Business name
          </label>
          <input id="business-name" type="text" required maxLength={200} value={formData.name} onChange={set('name')} className={inputClass} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="business-website" className="block text-sm font-medium text-gray-700 mb-1">
              Website
            </label>
            <input id="business-website" type="url" maxLength={500} placeholder="https://" value={formData.website} onChange={set('website')} className={inputClass} />
          </div>
          <div>
            <label htmlFor="business-locale" className="block text-sm font-medium text-gray-700 mb-1">
              Language of store texts
            </label>
            <select id="business-locale" value={formData.locale} onChange={set('locale')} className={inputClass}>
              {LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {LOCALE_NAMES[locale]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="business-currency" className="block text-sm font-medium text-gray-700 mb-1">
              Currency of every price
            </label>
            <input
              id="business-currency"
              required
              maxLength={3}
              pattern="[A-Za-z]{3}"
              title="A three-letter currency code, e.g. SEK"
              placeholder="SEK"
              value={formData.currency}
              onChange={set('currency')}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-gray-500">ISO 4217 code, e.g. SEK or EUR. Prices are entered and sent to the store in it.</p>
          </div>
          <div>
            <label htmlFor="business-email" className="block text-sm font-medium text-gray-700 mb-1">
              E-mail
            </label>
            <input id="business-email" type="email" maxLength={200} value={formData.email} onChange={set('email')} className={inputClass} />
          </div>
          <div>
            <label htmlFor="business-phone" className="block text-sm font-medium text-gray-700 mb-1">
              Phone
            </label>
            <input id="business-phone" type="tel" maxLength={50} value={formData.phone} onChange={set('phone')} className={inputClass} />
          </div>
        </div>
        <div>
          <label htmlFor="business-booking" className="block text-sm font-medium text-gray-700 mb-1">
            Booking link
          </label>
          <input
            id="business-booking"
            type="text"
            maxLength={500}
            placeholder="https://"
            value={formData.bookingUrl}
            onChange={set('bookingUrl')}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-gray-500">
            May use <code className="px-1 bg-gray-100 text-gray-700 rounded">{'{service_slug}'}</code>,{' '}
            <code className="px-1 bg-gray-100 text-gray-700 rounded">{'{service_name}'}</code>,{' '}
            <code className="px-1 bg-gray-100 text-gray-700 rounded">{'{entity_slug}'}</code> and{' '}
            <code className="px-1 bg-gray-100 text-gray-700 rounded">{'{entity_name}'}</code>, filled per service so the link opens on it.
          </p>
        </div>
        <div className="flex justify-end">
          <Button type="submit" isLoading={isSaving}>
            Save
          </Button>
        </div>
      </form>
    </Card>
  );
}
