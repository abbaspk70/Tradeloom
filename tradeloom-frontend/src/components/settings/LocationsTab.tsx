'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { WEEKDAYS } from '@tradeloom/contracts';
import { locationApi, ApiError } from '@/lib/api';
import { Button, Card, CardHeader, Modal } from '@/components/legacy';
import type { OpeningHours, ShopLocation, Weekday } from '@/types';

const inputClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm';

// "Mon 10:00–18:00 · Sat 11:00–16:00": a day with several periods shows them all; day names from weekdays.short
const hoursSummary = (hours: OpeningHours, dayName: (day: Weekday) => string, none: string) => {
  const open = WEEKDAYS.filter((day) => (hours[day] ?? []).length > 0);
  if (open.length === 0) return none;
  return open.map((day) => `${dayName(day)} ${(hours[day] ?? []).map((p) => `${p.opens}–${p.closes}`).join(', ')}`).join(' · ');
};

/** The Locations tab: the shop's locations in display order, each with an edit form. */
export function LocationsTab({ getToken }: { getToken: () => string | null }) {
  const t = useTranslations('settings.locations');
  const tc = useTranslations('common');
  const tw = useTranslations('weekdays');
  const [locations, setLocations] = useState<ShopLocation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // null: closed; 'new': a new location; otherwise the location edited
  const [editing, setEditing] = useState<ShopLocation | 'new' | null>(null);

  const fetchLocations = useCallback(
    (token: string) =>
      locationApi
        .getAll(token)
        .then(setLocations)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : t('loadFailed')))
        .finally(() => setIsLoading(false)),
    [t],
  );

  useEffect(() => {
    const token = getToken();
    if (token) fetchLocations(token);
  }, [getToken, fetchLocations]);

  const loadLocations = () => {
    const token = getToken();
    if (!token) return;
    setIsLoading(true);
    setError(null);
    fetchLocations(token);
  };

  const move = async (index: number, offset: number) => {
    const token = getToken();
    if (!token) return;
    const ids = locations.map((location) => location.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    try {
      setLocations(await locationApi.reorder(token, ids));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('reorderFailed'));
    }
  };

  const remove = async (location: ShopLocation) => {
    const token = getToken();
    if (!token || !window.confirm(t('confirmDelete', { name: location.name }))) return;
    try {
      await locationApi.delete(token, location.id);
      loadLocations();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('deleteFailed'));
    }
  };

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <CardHeader title={t('title')} description={t('description')} />
        <Button size="sm" onClick={() => setEditing('new')}>
          {t('add')}
        </Button>
      </div>

      {error && <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>}

      {isLoading ? (
        <p className="py-8 text-center text-sm text-gray-500">{tc('loading')}</p>
      ) : locations.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500">{t('none')}</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {locations.map((location, index) => (
            <li key={location.id} className="py-3 flex items-start gap-3">
              <div className="flex flex-col">
                <button type="button" aria-label={t('moveUp', { name: location.name })} disabled={index === 0} onClick={() => move(index, -1)} className="px-1 text-gray-500 hover:text-gray-700 disabled:opacity-30">
                  ▲
                </button>
                <button
                  type="button"
                  aria-label={t('moveDown', { name: location.name })}
                  disabled={index === locations.length - 1}
                  onClick={() => move(index, 1)}
                  className="px-1 text-gray-500 hover:text-gray-700 disabled:opacity-30"
                >
                  ▼
                </button>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900">
                  {location.name}
                  {!location.isActive && <span className="ml-2 text-xs font-normal text-gray-500">(inactive)</span>}
                </p>
                <p className="text-xs text-gray-500">
                  {location.street}
                  {location.district ? `, ${location.district}` : ''} · {location.postalCode} {location.city}
                </p>
                <p className="text-xs text-gray-500">{hoursSummary(location.openingHours, (day) => tw(`short.${day}`), t('noHours'))}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing(location)}>
                  {t('edit')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => remove(location)}>
                  {t('delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? t('add') : t('editTitle')} size="2xl">
        {editing !== null && (
          <LocationForm
            key={editing === 'new' ? 'new' : editing.id}
            location={editing === 'new' ? null : editing}
            getToken={getToken}
            onSaved={() => {
              setEditing(null);
              loadLocations();
            }}
          />
        )}
      </Modal>
    </Card>
  );
}

function LocationForm({
  location,
  getToken,
  onSaved,
}: {
  location: ShopLocation | null;
  getToken: () => string | null;
  onSaved: () => void;
}) {
  const t = useTranslations('settings.locations');
  const tc = useTranslations('common');
  const tw = useTranslations('weekdays');
  const [formData, setFormData] = useState({
    name: location?.name ?? '',
    slug: location?.slug ?? '',
    street: location?.street ?? '',
    district: location?.district ?? '',
    postalCode: location?.postalCode ?? '',
    city: location?.city ?? '',
    country: location?.country ?? 'SE',
    phone: location?.phone ?? '',
    email: location?.email ?? '',
    latitude: location?.latitude?.toString() ?? '',
    longitude: location?.longitude?.toString() ?? '',
    isActive: location?.isActive ?? true,
  });
  const [hours, setHours] = useState<OpeningHours>(location?.openingHours ?? {});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (field: keyof typeof formData) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFormData({ ...formData, [field]: e.target.value });

  // The form edits a day's first period; further ones (saved through the API) are kept
  const setDay = (day: Weekday, open: boolean, opens = '10:00', closes = '18:00') =>
    setHours({ ...hours, [day]: open ? [{ opens, closes }, ...(hours[day] ?? []).slice(1)] : [] });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;
    setIsSaving(true);
    setError(null);
    const orNull = (value: string) => value.trim() || null;
    const coordinate = (value: string) => (value.trim() ? Number(value.replace(',', '.')) : null);
    const data = {
      name: formData.name,
      street: formData.street,
      district: orNull(formData.district),
      postalCode: formData.postalCode,
      city: formData.city,
      country: formData.country.trim().toUpperCase(),
      phone: orNull(formData.phone),
      email: orNull(formData.email),
      latitude: coordinate(formData.latitude),
      longitude: coordinate(formData.longitude),
      openingHours: hours,
      isActive: formData.isActive,
    };
    try {
      if (location) await locationApi.update(token, location.id, { ...data, slug: formData.slug || undefined });
      else await locationApi.create(token, { ...data, slug: formData.slug || undefined });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const field = (id: keyof typeof formData, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`location-${id}`} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
      </label>
      <input id={`location-${id}`} type="text" value={formData[id] as string} onChange={set(id)} className={inputClass} {...props} />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {field('name', t('name'), { required: true, maxLength: 200 })}
        {field('slug', t('slug'), { maxLength: 100, pattern: '[a-z0-9-]+' })}
        {field('street', t('street'), { required: true, maxLength: 200 })}
        {field('district', t('district'), { maxLength: 100 })}
        {field('postalCode', t('postalCode'), { required: true, maxLength: 20 })}
        {field('city', t('city'), { required: true, maxLength: 100 })}
        {field('country', t('country'), { required: true, maxLength: 2, pattern: '[A-Za-z]{2}' })}
        {field('phone', t('phone'), { type: 'tel', maxLength: 50 })}
        {field('email', t('email'), { type: 'email', maxLength: 200 })}
        <div className="grid grid-cols-2 gap-2">
          {field('latitude', t('latitude'), { inputMode: 'decimal' })}
          {field('longitude', t('longitude'), { inputMode: 'decimal' })}
        </div>
      </div>

      <fieldset>
        <legend className="block text-sm font-medium text-gray-700 mb-2">{t('openingHours')}</legend>
        <div className="space-y-2">
          {WEEKDAYS.map((day) => {
            const periods = hours[day] ?? [];
            const open = periods.length > 0;
            return (
              <div key={day} className="flex items-center gap-3 text-sm">
                <label className="w-32 flex items-center gap-2">
                  <input type="checkbox" checked={open} onChange={(e) => setDay(day, e.target.checked)} />
                  {tw(`long.${day}`)}
                </label>
                {open ? (
                  <>
                    <input
                      type="time"
                      aria-label={t('opens', { day: tw(`long.${day}`) })}
                      value={periods[0].opens}
                      onChange={(e) => setDay(day, true, e.target.value, periods[0].closes)}
                      className="px-2 py-1 border border-gray-300 rounded"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      aria-label={t('closes', { day: tw(`long.${day}`) })}
                      value={periods[0].closes}
                      onChange={(e) => setDay(day, true, periods[0].opens, e.target.value)}
                      className="px-2 py-1 border border-gray-300 rounded"
                    />
                    {periods.length > 1 && <span className="text-xs text-gray-500">{t('morePeriods', { count: periods.length - 1 })}</span>}
                  </>
                ) : (
                  <span className="text-gray-500">{t('closed')}</span>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={formData.isActive} onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })} />
        {t('active')}
      </label>

      <div className="flex justify-end">
        <Button type="submit" isLoading={isSaving}>
          {tc('save')}
        </Button>
      </div>
    </form>
  );
}
