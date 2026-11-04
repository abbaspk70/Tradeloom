'use client';

import { useCallback, useEffect, useState } from 'react';
import { WEEKDAYS } from '@tradeloom/contracts';
import { locationApi, ApiError } from '@/lib/api';
import { Button, Card, CardHeader, Modal } from '@/components/ui';
import type { OpeningHours, ShopLocation, Weekday } from '@/types';

const WEEKDAY_NAMES: Record<Weekday, string> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
};

const inputClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm';

// "Mon 10:00–18:00 · Sat 11:00–16:00": a day with several periods shows them all
const hoursSummary = (hours: OpeningHours) => {
  const open = WEEKDAYS.filter((day) => (hours[day] ?? []).length > 0);
  if (open.length === 0) return 'No opening hours';
  return open
    .map((day) => `${WEEKDAY_NAMES[day].slice(0, 3)} ${(hours[day] ?? []).map((p) => `${p.opens}–${p.closes}`).join(', ')}`)
    .join(' · ');
};

/** The Locations tab: the shop's locations in display order, each with an edit form. */
export function LocationsTab({ getToken }: { getToken: () => string | null }) {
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
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load locations'))
        .finally(() => setIsLoading(false)),
    [],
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
      setError(err instanceof ApiError ? err.message : 'Failed to reorder locations');
    }
  };

  const remove = async (location: ShopLocation) => {
    const token = getToken();
    if (!token || !window.confirm(`Delete the location "${location.name}"?`)) return;
    try {
      await locationApi.delete(token, location.id);
      loadLocations();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete the location');
    }
  };

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <CardHeader title="Locations" description="Where customers find you: address, contacts and opening hours of each location." />
        <Button size="sm" onClick={() => setEditing('new')}>
          Add location
        </Button>
      </div>

      {error && <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>}

      {isLoading ? (
        <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
      ) : locations.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500">No locations yet</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {locations.map((location, index) => (
            <li key={location.id} className="py-3 flex items-start gap-3">
              <div className="flex flex-col">
                <button type="button" aria-label={`Move ${location.name} up`} disabled={index === 0} onClick={() => move(index, -1)} className="px-1 text-gray-400 hover:text-gray-700 disabled:opacity-30">
                  ▲
                </button>
                <button
                  type="button"
                  aria-label={`Move ${location.name} down`}
                  disabled={index === locations.length - 1}
                  onClick={() => move(index, 1)}
                  className="px-1 text-gray-400 hover:text-gray-700 disabled:opacity-30"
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
                <p className="text-xs text-gray-500">{hoursSummary(location.openingHours)}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing(location)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => remove(location)}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add location' : 'Edit location'} size="2xl">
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
      setError(err instanceof ApiError ? err.message : 'Failed to save the location');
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
        {field('name', 'Name', { required: true, maxLength: 200 })}
        {field('slug', 'Slug (from the name when empty)', { maxLength: 100, pattern: '[a-z0-9-]+' })}
        {field('street', 'Street', { required: true, maxLength: 200 })}
        {field('district', 'District', { maxLength: 100 })}
        {field('postalCode', 'Postal code', { required: true, maxLength: 20 })}
        {field('city', 'City', { required: true, maxLength: 100 })}
        {field('country', 'Country code', { required: true, maxLength: 2, pattern: '[A-Za-z]{2}' })}
        {field('phone', 'Phone (the business profile’s when empty)', { type: 'tel', maxLength: 50 })}
        {field('email', 'E-mail (the business profile’s when empty)', { type: 'email', maxLength: 200 })}
        <div className="grid grid-cols-2 gap-2">
          {field('latitude', 'Latitude', { inputMode: 'decimal' })}
          {field('longitude', 'Longitude', { inputMode: 'decimal' })}
        </div>
      </div>

      <fieldset>
        <legend className="block text-sm font-medium text-gray-700 mb-2">Opening hours</legend>
        <div className="space-y-2">
          {WEEKDAYS.map((day) => {
            const periods = hours[day] ?? [];
            const open = periods.length > 0;
            return (
              <div key={day} className="flex items-center gap-3 text-sm">
                <label className="w-32 flex items-center gap-2">
                  <input type="checkbox" checked={open} onChange={(e) => setDay(day, e.target.checked)} />
                  {WEEKDAY_NAMES[day]}
                </label>
                {open ? (
                  <>
                    <input
                      type="time"
                      aria-label={`${WEEKDAY_NAMES[day]} opens`}
                      value={periods[0].opens}
                      onChange={(e) => setDay(day, true, e.target.value, periods[0].closes)}
                      className="px-2 py-1 border border-gray-300 rounded"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      aria-label={`${WEEKDAY_NAMES[day]} closes`}
                      value={periods[0].closes}
                      onChange={(e) => setDay(day, true, periods[0].opens, e.target.value)}
                      className="px-2 py-1 border border-gray-300 rounded"
                    />
                    {periods.length > 1 && <span className="text-xs text-gray-500">+{periods.length - 1} more (kept)</span>}
                  </>
                ) : (
                  <span className="text-gray-500">Closed</span>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={formData.isActive} onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })} />
        Active (shown to customers)
      </label>

      <div className="flex justify-end">
        <Button type="submit" isLoading={isSaving}>
          Save
        </Button>
      </div>
    </form>
  );
}
