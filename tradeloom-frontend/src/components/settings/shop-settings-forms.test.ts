import { describe, expect, it } from 'vitest';
import type { ContentGuidelines, ShopLocation } from '@/types';
import { businessFormSchema, toBusinessForm, toBusinessRequest } from './business-form';
import { guidelinesFormSchema, toGuidelinesForm, toGuidelinesRequest } from './guidelines-form';
import { hoursSummary, locationFormSchema, toLocationForm, toLocationRequest, type LocationForm } from './location-form';

const issues = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) => (result.error?.issues ?? []).map((issue) => issue.path.join('.'));

describe('business form', () => {
  it('starts a shop without a profile from the defaults', () => {
    expect(toBusinessForm(null)).toMatchObject({ name: '', locale: 'sv-SE', currency: 'SEK' });
  });

  it('sends an emptied field as null, so it is cleared', () => {
    const form = { ...toBusinessForm(null), name: 'Mobilfixarna', website: '  ', email: 'hej@example.test' };
    expect(toBusinessRequest(form)).toEqual({ name: 'Mobilfixarna', website: null, email: 'hej@example.test', phone: null, bookingUrl: null, locale: 'sv-SE', currency: 'SEK' });
  });

  it('puts the contract’s issues on their fields', () => {
    const form = { ...toBusinessForm(null), name: '', website: 'mobilfixarna.se', currency: 'kronor', bookingUrl: 'boka.se/{service_slug}' };
    expect(issues(businessFormSchema.safeParse(form)).sort()).toEqual(['bookingUrl', 'currency', 'name', 'website']);
    expect(businessFormSchema.safeParse({ ...form, name: 'Mobilfixarna', website: 'https://mobilfixarna.se', currency: 'sek', bookingUrl: 'https://boka.se/{service_slug}' }).success).toBe(true);
  });
});

const LOCATION: ShopLocation = {
  id: 'loc-1',
  name: 'Mobilfixarna Södermalm',
  slug: 'sodermalm',
  street: 'Götgatan 1',
  district: null,
  postalCode: '118 46',
  city: 'Stockholm',
  country: 'SE',
  latitude: 59.3,
  longitude: null,
  phone: null,
  email: null,
  openingHours: {
    monday: [{ opens: '10:00', closes: '18:00' }],
    saturday: [
      { opens: '10:00', closes: '12:00' },
      { opens: '13:00', closes: '16:00' },
    ],
  },
  isActive: true,
  position: 0,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  tenantId: 'tenant-1',
};

describe('location form', () => {
  it('edits a day’s first period and keeps the further ones', () => {
    const form = toLocationForm(LOCATION);
    expect(form.hours.saturday).toEqual({ open: true, opens: '10:00', closes: '12:00', more: [{ opens: '13:00', closes: '16:00' }] });
    expect(form.hours.sunday).toEqual({ open: false, opens: '10:00', closes: '18:00', more: [] });
    form.hours.saturday.closes = '12:30';
    expect(toLocationRequest(form).openingHours).toMatchObject({
      saturday: [
        { opens: '10:00', closes: '12:30' },
        { opens: '13:00', closes: '16:00' },
      ],
      sunday: [],
    });
  });

  it('builds the request: a comma in a coordinate, the country in capitals, empty fields cleared, no slug made here', () => {
    const form: LocationForm = { ...toLocationForm(null), name: 'Ny plats', street: 'Gatan 2', postalCode: '111 11', city: 'Stockholm', country: 'se', latitude: '59,33', district: ' ' };
    expect(toLocationRequest(form)).toMatchObject({ slug: undefined, country: 'SE', latitude: 59.33, longitude: null, district: null, isActive: true });
    expect(locationFormSchema.safeParse(form).success).toBe(true);
  });

  it('shows a day that closes before it opens on its own row', () => {
    const form = toLocationForm(LOCATION);
    form.hours.monday.closes = '09:00';
    form.name = '';
    expect(issues(locationFormSchema.safeParse(form)).sort()).toEqual(['hours.monday', 'name']);
  });

  it('a closed day’s times are not checked', () => {
    const form = toLocationForm(LOCATION);
    form.hours.tuesday = { open: false, opens: '18:00', closes: '10:00', more: [] };
    expect(locationFormSchema.safeParse(form).success).toBe(true);
  });

  it('sums up the hours, every period of a day', () => {
    expect(hoursSummary(LOCATION.openingHours as never, (day) => day.slice(0, 3))).toBe('mon 10:00–18:00 · sat 10:00–12:00, 13:00–16:00');
    expect(hoursSummary({}, (day) => day)).toBeNull();
  });
});

describe('content guidelines form', () => {
  const saved: ContentGuidelines = { text: 'Skriv kort.', seoTitleMax: 70, seoDescriptionMax: 160, updatedAt: null };

  it('types the limits as text and sends them as numbers', () => {
    expect(toGuidelinesForm(saved)).toEqual({ text: 'Skriv kort.', seoTitleMax: '70', seoDescriptionMax: '160' });
    expect(toGuidelinesRequest({ text: '', seoTitleMax: ' 60 ', seoDescriptionMax: '150' })).toEqual({ text: '', seoTitleMax: 60, seoDescriptionMax: 150 });
  });

  it('an empty, too small or broken limit is an issue on its field', () => {
    expect(issues(guidelinesFormSchema.safeParse({ text: '', seoTitleMax: '', seoDescriptionMax: '5' })).sort()).toEqual(['seoDescriptionMax', 'seoTitleMax']);
    expect(issues(guidelinesFormSchema.safeParse({ text: '', seoTitleMax: '70.5', seoDescriptionMax: '160' }))).toEqual(['seoTitleMax']);
  });
});
